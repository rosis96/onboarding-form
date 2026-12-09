<?php

namespace App\Services\Blocklists;

use App\Models\BlocklistEntry;
use App\Models\BlocklistImport;
use App\Models\BlocklistImportRow;
use App\Models\Client;
use App\Models\GlobalSuppressionEntry;
use App\Models\UploadedFile;
use App\Services\AuditLogger;
use App\Support\SpreadsheetReader;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class BlocklistService
{
    public const MAX_IMPORT_ROWS = 100_000;

    public function __construct(
        private readonly BlocklistNormalizer $normalizer,
        private readonly AuditLogger $audit,
        private readonly SpreadsheetReader $reader,
    ) {}

    /**
     * @param  array{type: string, id: string|null}  $actor
     */
    public function addManual(Client $client, string $value, ?string $type, string $category, ?string $notes, array $actor, bool $preserveSubdomains = false): BlocklistEntry
    {
        $result = $this->normalizer->normalize($value, $type, $preserveSubdomains);
        if ($result['error'] !== null) {
            throw ValidationException::withMessages(['value' => $result['error']]);
        }

        $existing = BlocklistEntry::withTrashed()->where('client_id', $client->id)
            ->where('entry_type', $result['type'])->where('normalized_value', $result['normalized'])->first();
        if ($existing && ! $existing->trashed()) {
            throw ValidationException::withMessages(['value' => 'This entry is already on the blocklist.']);
        }

        $attributes = [
            'entry_type' => $result['type'],
            'original_value' => mb_substr($value, 0, 1000),
            'normalized_value' => $result['normalized'],
            'category' => $this->category($category),
            'notes' => $notes,
            'source' => $actor['type'] === 'client' ? 'client_manual' : 'manual',
            'added_by_type' => $actor['type'],
            'added_by_id' => $actor['id'],
            'is_protected' => $category === 'unsubscribed',
        ];

        if ($existing) {
            $existing->restore();
            $existing->fill($attributes)->save();
            $entry = $existing;
        } else {
            $entry = new BlocklistEntry($attributes);
            $entry->client_id = $client->id;
            $entry->save();
        }

        $this->audit->actor($actor, 'blocklist.entry_added', $entry, ['type' => $entry->entry_type, 'category' => $entry->category]);

        return $entry;
    }

    /**
     * Step 1 (file): read headers and a sample, suggest a column mapping.
     *
     * @param  array{type: string, id: string|null}  $actor
     * @return array<string, mixed>
     */
    public function startFileImport(Client $client, UploadedFile $file, array $actor): array
    {
        $absolute = $this->localCopy($file);
        try {
            [$headers, $sample, $total] = $this->reader->inspect($absolute, $file->extension, 20);
        } finally {
            @unlink($absolute);
        }

        if ($total > self::MAX_IMPORT_ROWS) {
            throw ValidationException::withMessages(['file' => 'Files may contain at most '.number_format(self::MAX_IMPORT_ROWS).' rows. Split the file and import it in parts.']);
        }

        $import = new BlocklistImport([
            'method' => $file->extension === 'xlsx' ? 'xlsx' : 'csv',
            'uploaded_file_id' => $file->id,
            'original_filename' => $file->display_name,
            'status' => 'mapping',
            'headers' => $headers,
            'total_rows' => $total,
            'created_by_type' => $actor['type'],
            'created_by_id' => $actor['id'],
        ]);
        $import->client_id = $client->id;
        $import->save();

        return [
            'import' => $this->presentImport($import),
            'headers' => $headers,
            'sample_rows' => $sample,
            'suggested_mapping' => $this->suggestMapping($headers),
        ];
    }

    /**
     * @param  array<int, string>  $headers
     * @return array<string, mixed>
     */
    public function suggestMapping(array $headers): array
    {
        $columns = [];
        $category = null;
        $notes = null;
        foreach ($headers as $index => $header) {
            $h = mb_strtolower(trim((string) $header));
            $type = match (true) {
                str_contains($h, 'linkedin') && (str_contains($h, 'profile') || str_contains($h, 'person')) => 'linkedin_profile',
                str_contains($h, 'linkedin') => 'linkedin_company',
                str_contains($h, 'email') || str_contains($h, 'e-mail') => 'email',
                str_contains($h, 'domain') || str_contains($h, 'website') || str_contains($h, 'url') || $h === 'site' => 'domain',
                str_contains($h, 'company') || str_contains($h, 'organization') || str_contains($h, 'account') || $h === 'name' => 'company_name',
                default => null,
            };
            if ($type) {
                $columns[] = ['column' => $index, 'type' => $type];
            }
            if ($category === null && (str_contains($h, 'category') || str_contains($h, 'reason') || str_contains($h, 'type'))) {
                $category = $index;
            }
            if ($notes === null && (str_contains($h, 'note') || str_contains($h, 'comment'))) {
                $notes = $index;
            }
        }
        if ($columns === [] && $headers !== []) {
            $columns[] = ['column' => 0, 'type' => 'auto'];
        }

        return ['columns' => $columns, 'category_column' => $category, 'notes_column' => $notes, 'has_header' => true];
    }

    /**
     * Step 1 (paste): create an import from pasted text.
     *
     * @param  array{type: string, id: string|null}  $actor
     */
    public function startPasteImport(Client $client, string $text, array $actor): BlocklistImport
    {
        $values = $this->normalizer->splitPasted($text);
        if ($values === []) {
            throw ValidationException::withMessages(['text' => 'Paste at least one entry.']);
        }
        if (count($values) > 20_000) {
            throw ValidationException::withMessages(['text' => 'Paste at most 20,000 entries at a time, or upload a CSV file.']);
        }

        $import = new BlocklistImport([
            'method' => 'paste',
            'status' => 'mapping',
            'headers' => ['Value'],
            'total_rows' => count($values),
            'created_by_type' => $actor['type'],
            'created_by_id' => $actor['id'],
        ]);
        $import->client_id = $client->id;
        $import->save();

        // Store pasted values as raw rows so preview/confirm share one code path.
        foreach (array_chunk($values, 1000) as $chunkIndex => $chunk) {
            BlocklistImportRow::insert(array_map(fn ($value, $i) => [
                'blocklist_import_id' => $import->id,
                'row_number' => $chunkIndex * 1000 + $i + 1,
                'raw' => json_encode([$value]),
                'status' => 'pending',
            ], $chunk, array_keys($chunk)));
        }

        return $import;
    }

    /**
     * Step 2: apply the mapping, normalize, validate and detect duplicates (no entries written yet).
     *
     * @param  array<string, mixed>  $mapping
     * @return array<string, mixed>
     */
    public function preview(BlocklistImport $import, array $mapping, ?string $defaultCategory, bool $preserveSubdomains): array
    {
        if (in_array($import->status, ['confirmed', 'cancelled'], true)) {
            throw ValidationException::withMessages(['import' => 'This import has already been completed.']);
        }

        $columns = array_values(array_filter($mapping['columns'] ?? [], fn ($c) => isset($c['column'])));
        if ($import->method === 'paste') {
            $columns = [['column' => 0, 'type' => $mapping['columns'][0]['type'] ?? 'auto']];
        }
        if ($columns === []) {
            throw ValidationException::withMessages(['mapping' => 'Map at least one column to an entry type.']);
        }
        foreach ($columns as $column) {
            if (! in_array($column['type'] ?? 'auto', ['auto', ...BlocklistNormalizer::TYPES, 'website'], true)) {
                throw ValidationException::withMessages(['mapping' => 'Unsupported column type.']);
            }
        }

        $rawRows = $this->rawRows($import, (bool) ($mapping['has_header'] ?? true));
        $import->rows()->delete();

        $seen = [];
        $records = [];
        $counts = ['valid' => 0, 'invalid' => 0, 'duplicate' => 0];
        $rowNumber = 0;

        foreach ($rawRows as $row) {
            $rowNumber++;
            $category = $this->category(isset($mapping['category_column']) && $mapping['category_column'] !== null
                ? (string) ($row[(int) $mapping['category_column']] ?? '') : '', $defaultCategory);

            foreach ($columns as $column) {
                $raw = trim((string) ($row[(int) $column['column']] ?? ''));
                if ($raw === '') {
                    continue;
                }
                $result = $this->normalizer->normalize($raw, $column['type'] === 'website' ? 'domain' : ($column['type'] ?? 'auto'), $preserveSubdomains);
                $status = 'valid';
                $error = $result['error'];
                if ($error !== null) {
                    $status = 'invalid';
                } else {
                    $key = $result['type'].'|'.$result['normalized'];
                    if (isset($seen[$key])) {
                        $status = 'duplicate_in_file';
                        $error = "Duplicate of row {$seen[$key]}";
                    } else {
                        $seen[$key] = $rowNumber;
                    }
                }

                $records[] = [
                    'blocklist_import_id' => $import->id,
                    'row_number' => $rowNumber,
                    'raw' => json_encode(array_slice($row, 0, 30)),
                    'entry_type' => $result['type'],
                    'original_value' => mb_substr($raw, 0, 1000),
                    'normalized_value' => $result['normalized'],
                    'category' => $category,
                    'status' => $status,
                    'error' => $error ? mb_substr($error, 0, 255) : null,
                ];

                if (count($records) >= 1000) {
                    BlocklistImportRow::insert($records);
                    $records = [];
                }
            }
        }
        if ($records !== []) {
            BlocklistImportRow::insert($records);
        }

        // Duplicates against existing client entries.
        $import->rows()->where('status', 'valid')->select('id', 'entry_type', 'normalized_value')
            ->chunkById(1000, function ($chunk) use ($import) {
                $existing = BlocklistEntry::where('client_id', $import->client_id)
                    ->whereIn('normalized_value', $chunk->pluck('normalized_value'))
                    ->get(['entry_type', 'normalized_value'])
                    ->map(fn ($e) => $e->entry_type.'|'.$e->normalized_value)->flip();
                $dupes = $chunk->filter(fn ($r) => isset($existing[$r->entry_type.'|'.$r->normalized_value]))->pluck('id');
                if ($dupes->isNotEmpty()) {
                    BlocklistImportRow::whereIn('id', $dupes)->update(['status' => 'duplicate_existing', 'error' => 'Already on the blocklist']);
                }
            });

        $summary = $this->summary($import);
        $import->forceFill([
            'status' => 'preview',
            'column_mapping' => $mapping,
            'default_category' => $this->category($defaultCategory ?? 'other'),
            'preserve_subdomains' => $preserveSubdomains,
            'total_rows' => $rowNumber,
            'valid_rows' => $summary['valid'],
            'invalid_rows' => $summary['invalid'],
            'duplicate_rows' => $summary['duplicate_in_file'] + $summary['duplicate_existing'],
        ])->save();

        // Problem rows first so the reviewer sees what will be skipped and why.
        $rows = $import->rows()
            ->orderByRaw("CASE WHEN status = 'valid' THEN 1 ELSE 0 END")->orderBy('row_number')
            ->limit(200)
            ->get(['row_number', 'entry_type', 'original_value', 'normalized_value', 'category', 'status', 'error']);

        return ['import' => $this->presentImport($import), 'summary' => $summary, 'rows' => $rows];
    }

    /**
     * @return array<string, int>
     */
    public function summary(BlocklistImport $import): array
    {
        $counts = $import->rows()->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status');

        return [
            'valid' => (int) ($counts['valid'] ?? 0),
            'invalid' => (int) ($counts['invalid'] ?? 0),
            'duplicate_in_file' => (int) ($counts['duplicate_in_file'] ?? 0),
            'duplicate_existing' => (int) ($counts['duplicate_existing'] ?? 0),
            'imported' => (int) ($counts['imported'] ?? 0),
        ];
    }

    /**
     * Step 3: write valid rows as entries.
     *
     * @param  array{type: string, id: string|null}  $actor
     */
    public function confirm(BlocklistImport $import, array $actor): BlocklistImport
    {
        if ($import->status !== 'preview') {
            throw ValidationException::withMessages(['import' => 'Preview the import before confirming it.']);
        }

        $imported = 0;
        DB::transaction(function () use ($import, $actor, &$imported) {
            $import->rows()->where('status', 'valid')->orderBy('id')->chunkById(1000, function ($rows) use ($import, $actor, &$imported) {
                $now = now();
                $payload = $rows->map(fn (BlocklistImportRow $row) => [
                    'id' => (string) Str::ulid(),
                    'client_id' => $import->client_id,
                    'entry_type' => $row->entry_type,
                    'original_value' => $row->original_value,
                    'normalized_value' => $row->normalized_value,
                    'category' => $row->category ?? $import->default_category ?? 'other',
                    'source' => $import->method,
                    'is_protected' => ($row->category ?? $import->default_category) === 'unsubscribed',
                    'blocklist_import_id' => $import->id,
                    'added_by_type' => $actor['type'],
                    'added_by_id' => $actor['id'],
                    'created_at' => $now,
                    'updated_at' => $now,
                ])->all();
                // Previously deleted identical entries are restored rather than duplicated.
                $trashed = BlocklistEntry::onlyTrashed()->where('client_id', $import->client_id)
                    ->whereIn('normalized_value', $rows->pluck('normalized_value'))->get();
                foreach ($trashed as $entry) {
                    if ($rows->contains(fn ($r) => $r->entry_type === $entry->entry_type && $r->normalized_value === $entry->normalized_value)) {
                        $entry->restore();
                        $imported++;
                    }
                }
                $imported += BlocklistEntry::insertOrIgnore($payload);
                BlocklistImportRow::whereIn('id', $rows->pluck('id'))->update(['status' => 'imported']);
            });

            $import->forceFill(['status' => 'confirmed', 'imported_rows' => $imported, 'confirmed_at' => now()])->save();
        });

        $this->audit->actor($actor, 'blocklist.imported', $import, ['method' => $import->method, 'imported' => $imported, 'invalid' => $import->invalid_rows]);

        return $import->refresh();
    }

    /**
     * Raw spreadsheet rows (or pasted values) for an import.
     *
     * @return iterable<int, array<int, string>>
     */
    private function rawRows(BlocklistImport $import, bool $hasHeader): iterable
    {
        if ($import->method === 'paste') {
            $values = BlocklistImportRow::where('blocklist_import_id', $import->id)->orderBy('row_number')->pluck('raw')->map(fn ($raw) => is_array($raw) ? $raw : (array) json_decode((string) $raw, true))->all();

            return $values;
        }

        $file = $import->file;
        $absolute = $this->localCopy($file);
        $rows = iterator_to_array($this->reader->rows($absolute, $file->extension, $hasHeader), false);
        @unlink($absolute);

        return $rows;
    }

    public function localCopy(UploadedFile $file): string
    {
        $temp = tempnam(sys_get_temp_dir(), 'rcbl').'.'.$file->extension;
        file_put_contents($temp, Storage::disk($file->disk)->get($file->path));

        return $temp;
    }

    public function category(?string $value, ?string $default = 'other'): string
    {
        $value = mb_strtolower(trim((string) $value));
        if (isset(BlocklistNormalizer::CATEGORIES[$value])) {
            return $value;
        }
        foreach (BlocklistNormalizer::CATEGORIES as $key => $label) {
            if ($value !== '' && (str_contains(mb_strtolower($label), $value) || str_contains($value, str_replace('_', ' ', $key)))) {
                return $key;
            }
        }

        return $default && isset(BlocklistNormalizer::CATEGORIES[$default]) ? $default : 'other';
    }

    /**
     * @return array<string, mixed>
     */
    public function presentImport(BlocklistImport $import): array
    {
        return [
            'id' => $import->id,
            'method' => $import->method,
            'original_filename' => $import->original_filename,
            'status' => $import->status,
            'total_rows' => $import->total_rows,
            'valid_rows' => $import->valid_rows,
            'invalid_rows' => $import->invalid_rows,
            'duplicate_rows' => $import->duplicate_rows,
            'imported_rows' => $import->imported_rows,
            'default_category' => $import->default_category,
            'preserve_subdomains' => $import->preserve_subdomains,
            'created_by_type' => $import->created_by_type,
            'confirmed_at' => $import->confirmed_at?->toIso8601String(),
            'created_at' => $import->created_at?->toIso8601String(),
        ];
    }

    /**
     * Delete entries. Protected (opt-out) entries require suppression permission and are skipped otherwise.
     *
     * @param  array<int, string>  $ids
     * @param  array{type: string, id: string|null}  $actor
     * @return array{deleted: int, skipped_protected: int}
     */
    public function delete(Client $client, array $ids, array $actor, bool $canRemoveProtected): array
    {
        $entries = BlocklistEntry::where('client_id', $client->id)->whereIn('id', $ids)->get();
        $deleted = 0;
        $skipped = 0;
        foreach ($entries as $entry) {
            if ($entry->is_protected && ! $canRemoveProtected) {
                $skipped++;

                continue;
            }
            if ($actor['type'] === 'client' && $entry->added_by_type !== 'client') {
                $skipped++;

                continue;
            }
            $entry->delete();
            $deleted++;
        }

        $this->audit->actor($actor, 'blocklist.entries_deleted', $client, ['deleted' => $deleted, 'skipped' => $skipped]);

        return ['deleted' => $deleted, 'skipped_protected' => $skipped];
    }

    /**
     * Match a single prospect against client and global rules.
     *
     * @param  array{email?: string|null, domain?: string|null, company?: string|null, linkedin?: string|null}  $prospect
     * @param  array<string, array<string, string>>  $index  type => normalized => reason
     * @return array<int, string> Reasons (empty when unmatched).
     */
    public function match(array $prospect, array $index): array
    {
        $reasons = [];
        $check = function (string $type, ?string $value, string $label) use ($index, &$reasons) {
            if ($value !== null && isset($index[$type][$value])) {
                $reasons[] = "{$label} matches {$index[$type][$value]}";
            }
        };

        $email = ! empty($prospect['email']) ? $this->normalizer->normalize((string) $prospect['email'], 'email') : null;
        if ($email && $email['normalized']) {
            $check('email', $email['normalized'], 'Email');
            $emailDomain = substr((string) strrchr($email['normalized'], '@'), 1);
            $check('subdomain', $emailDomain, 'Email domain');
            $check('domain', $this->normalizer->rootDomain($emailDomain), 'Email domain');
        }
        if (! empty($prospect['domain'])) {
            $host = $this->normalizer->normalize((string) $prospect['domain'], 'domain', true);
            if ($host['normalized']) {
                $check('subdomain', $host['normalized'], 'Website');
                $check('domain', $this->normalizer->rootDomain($host['normalized']), 'Website');
            }
        }
        if (! empty($prospect['company'])) {
            $check('company_name', $this->normalizer->companyKey((string) $prospect['company']), 'Company name');
        }
        if (! empty($prospect['linkedin'])) {
            $li = $this->normalizer->normalize((string) $prospect['linkedin'], 'auto');
            if ($li['normalized']) {
                $check((string) $li['type'], $li['normalized'], 'LinkedIn URL');
            }
        }

        return array_values(array_unique($reasons));
    }

    /**
     * Build a lookup index of every applicable rule for a client (client entries + global suppression).
     *
     * @return array<string, array<string, string>>
     */
    public function buildIndex(Client $client): array
    {
        $index = [];
        BlocklistEntry::where('client_id', $client->id)->select('id', 'entry_type', 'normalized_value', 'category')
            ->chunkById(5000, function ($entries) use (&$index) {
                foreach ($entries as $entry) {
                    $index[$entry->entry_type][$entry->normalized_value] = 'client blocklist ('.(BlocklistNormalizer::CATEGORIES[$entry->category] ?? $entry->category).')';
                }
            });
        GlobalSuppressionEntry::select('id', 'entry_type', 'normalized_value', 'reason')
            ->chunkById(5000, function ($entries) use (&$index) {
                foreach ($entries as $entry) {
                    $index[$entry->entry_type][$entry->normalized_value] = "global suppression ({$entry->reason})";
                }
            });

        return $index;
    }

    /**
     * @param  array{type: string, id: string|null}  $actor
     */
    public function addGlobal(string $value, ?string $type, string $reason, ?string $notes, ?string $sourceClientId, ?string $userId): GlobalSuppressionEntry
    {
        $result = $this->normalizer->normalize($value, $type);
        if ($result['error'] !== null) {
            throw ValidationException::withMessages(['value' => $result['error']]);
        }

        return GlobalSuppressionEntry::firstOrCreate(
            ['entry_type' => $result['type'], 'normalized_value' => $result['normalized']],
            ['original_value' => mb_substr($value, 0, 1000), 'reason' => $reason, 'notes' => $notes, 'source_client_id' => $sourceClientId, 'added_by' => $userId],
        );
    }
}
