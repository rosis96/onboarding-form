<?php

namespace App\Jobs;

use App\Models\BlocklistCheckJob;
use App\Models\UploadedFile;
use App\Services\Blocklists\BlocklistService;
use App\Support\CsvSafety;
use App\Support\SpreadsheetReader;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Throwable;

/**
 * Checks an uploaded lead list against the client's blocklist and global suppression rules.
 * Produces a CSV with match flags and exclusion reasons.
 */
class RunBlocklistCheck implements ShouldQueue
{
    use Queueable;

    public int $tries = 2;

    public int $timeout = 900;

    public function __construct(public readonly string $checkJobId) {}

    public function handle(BlocklistService $blocklists, SpreadsheetReader $reader): void
    {
        $job = BlocklistCheckJob::with('client', 'file')->findOrFail($this->checkJobId);
        $job->forceFill(['status' => 'processing'])->save();

        try {
            $index = $blocklists->buildIndex($job->client);
            $mapping = $job->column_mapping ?? [];
            $source = $blocklists->localCopy($job->file);
            [$headers] = $reader->inspect($source, $job->file->extension, 1);

            $resultId = (string) Str::ulid();
            $relative = "clients/{$job->client_id}/".now()->format('Y/m')."/{$resultId}.csv";
            $temp = tempnam(sys_get_temp_dir(), 'rcchk');
            $out = fopen($temp, 'wb');
            fputcsv($out, CsvSafety::row([...$headers, 'blocklist_match', 'match_reasons']), ',', '"', '');

            $total = 0;
            $matched = 0;
            $byReason = [];
            $samples = [];
            foreach ($reader->rows($source, $job->file->extension, true) as $row) {
                $total++;
                $prospect = [
                    'email' => isset($mapping['email']) ? ($row[$mapping['email']] ?? null) : null,
                    'domain' => isset($mapping['domain']) ? ($row[$mapping['domain']] ?? null) : null,
                    'company' => isset($mapping['company']) ? ($row[$mapping['company']] ?? null) : null,
                    'linkedin' => isset($mapping['linkedin']) ? ($row[$mapping['linkedin']] ?? null) : null,
                ];
                $reasons = $blocklists->match($prospect, $index);
                if ($reasons !== []) {
                    $matched++;
                    foreach ($reasons as $reason) {
                        $key = preg_replace('/^.* matches /', '', $reason) ?? $reason;
                        $byReason[$key] = ($byReason[$key] ?? 0) + 1;
                    }
                    if (count($samples) < 100) {
                        $samples[] = ['row' => $total, 'values' => array_filter($prospect), 'reasons' => $reasons];
                    }
                }
                fputcsv($out, CsvSafety::row([...$row, $reasons === [] ? 'no' : 'yes', implode('; ', $reasons)]), ',', '"', '');
            }
            fclose($out);
            @unlink($source);

            $disk = (string) config('app.uploads_disk', 'private');
            Storage::disk($disk)->put($relative, fopen($temp, 'rb'));
            $result = new UploadedFile([
                'disk' => $disk,
                'path' => $relative,
                'original_name' => 'blocklist-check-'.now()->format('Ymd-His').'.csv',
                'display_name' => 'blocklist-check-'.now()->format('Ymd-His').'.csv',
                'mime_type' => 'text/csv',
                'extension' => 'csv',
                'size' => filesize($temp) ?: 0,
                'checksum' => hash_file('sha256', $temp),
                'category' => 'lead_list',
                'status' => 'clean',
                'uploaded_by_type' => 'system',
            ]);
            $result->id = $resultId;
            $result->client_id = $job->client_id;
            $result->save();
            @unlink($temp);

            arsort($byReason);
            $job->forceFill([
                'status' => 'completed',
                'result_file_id' => $result->id,
                'total_rows' => $total,
                'matched_rows' => $matched,
                'unmatched_rows' => $total - $matched,
                'summary' => ['by_reason' => array_slice($byReason, 0, 50, true), 'samples' => $samples],
                'completed_at' => now(),
            ])->save();
        } catch (Throwable $e) {
            $job->forceFill(['status' => 'failed', 'error' => mb_substr($e->getMessage(), 0, 1000)])->save();

            throw $e;
        }
    }
}
