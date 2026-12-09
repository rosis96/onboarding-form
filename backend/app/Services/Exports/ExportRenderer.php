<?php

namespace App\Services\Exports;

use App\Support\CsvSafety;
use Barryvdh\DomPDF\Facade\Pdf;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use RuntimeException;
use ZipArchive;

/**
 * Renders a built export payload to the requested format and returns a local temporary file path.
 */
class ExportRenderer
{
    public const FORMATS = ['csv', 'xlsx', 'json', 'pdf', 'md', 'txt', 'zip'];

    public const MIME = [
        'csv' => 'text/csv',
        'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'json' => 'application/json',
        'pdf' => 'application/pdf',
        'md' => 'text/markdown',
        'txt' => 'text/plain',
        'zip' => 'application/zip',
    ];

    /**
     * @param  array{client: array<string, mixed>, generated_at: string, sections: array<string, array{title: string, rows: array<int, array<string, mixed>>}>}  $payload
     * @param  array<int, array{name: string, path: string}>  $attachments  Local paths of clean files to include (ZIP only).
     * @return array{path: string, extension: string}
     */
    public function render(array $payload, string $format, array $attachments = []): array
    {
        // Several CSV sections cannot share one CSV file; they are bundled as a ZIP of CSVs.
        if ($format === 'csv' && count($payload['sections']) > 1) {
            return ['path' => $this->zip($payload, ['csv'], []), 'extension' => 'zip'];
        }

        return match ($format) {
            'csv' => ['path' => $this->csv($payload['sections'][array_key_first($payload['sections'])]['rows'] ?? []), 'extension' => 'csv'],
            'xlsx' => ['path' => $this->xlsx($payload), 'extension' => 'xlsx'],
            'json' => ['path' => $this->write(json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)), 'extension' => 'json'],
            'pdf' => ['path' => $this->pdf($payload), 'extension' => 'pdf'],
            'md' => ['path' => $this->write($this->markdown($payload)), 'extension' => 'md'],
            'txt' => ['path' => $this->write($this->text($payload)), 'extension' => 'txt'],
            'zip' => ['path' => $this->zip($payload, ['json', 'csv', 'md'], $attachments), 'extension' => 'zip'],
            default => throw new RuntimeException('Unsupported export format.'),
        };
    }

    private function write(string $contents): string
    {
        $path = tempnam(sys_get_temp_dir(), 'rcexp');
        file_put_contents($path, $contents);

        return $path;
    }

    /**
     * @param  array<int, array<string, mixed>>  $rows
     * @return array<int, string>
     */
    private function headers(array $rows): array
    {
        $headers = [];
        foreach ($rows as $row) {
            foreach (array_keys($row) as $key) {
                $headers[$key] = true;
            }
        }

        return array_keys($headers);
    }

    /**
     * @param  array<int, array<string, mixed>>  $rows
     */
    private function csv(array $rows): string
    {
        $path = tempnam(sys_get_temp_dir(), 'rcexp');
        $out = fopen($path, 'wb');
        fwrite($out, "\xEF\xBB\xBF");
        $headers = $this->headers($rows);
        fputcsv($out, $headers, ',', '"', '');
        foreach ($rows as $row) {
            fputcsv($out, CsvSafety::row(array_map(fn ($h) => $row[$h] ?? '', $headers)), ',', '"', '');
        }
        fclose($out);

        return $path;
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    private function xlsx(array $payload): string
    {
        $book = new Spreadsheet;
        $book->getProperties()->setCreator('Revcadence Client OS')->setTitle($payload['client']['company_name'].' export');
        $book->removeSheetByIndex(0);

        foreach ($payload['sections'] as $key => $section) {
            $sheet = $book->createSheet();
            $sheet->setTitle(mb_substr(preg_replace('/[\\\\\/\?\*\[\]:]/', '', $section['title']) ?: $key, 0, 31));
            $headers = $this->headers($section['rows']);
            foreach ($headers as $col => $header) {
                $sheet->setCellValueExplicit([$col + 1, 1], (string) $header, DataType::TYPE_STRING);
                $sheet->getStyle([$col + 1, 1])->getFont()->setBold(true);
            }
            foreach ($section['rows'] as $r => $row) {
                foreach ($headers as $col => $header) {
                    // Explicit string type prevents any value from being evaluated as a formula.
                    $sheet->setCellValueExplicit([$col + 1, $r + 2], CsvSafety::cell($row[$header] ?? ''), DataType::TYPE_STRING);
                }
            }
            $sheet->freezePane('A2');
        }
        if ($book->getSheetCount() === 0) {
            $book->createSheet()->setTitle('Export');
        }

        $path = tempnam(sys_get_temp_dir(), 'rcexp');
        (new Xlsx($book))->save($path);
        $book->disconnectWorksheets();

        return $path;
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    private function pdf(array $payload): string
    {
        $html = view('exports.pdf', ['payload' => $payload])->render();
        $path = tempnam(sys_get_temp_dir(), 'rcexp');
        Pdf::loadHTML($html)->setPaper('a4')->setOption(['isRemoteEnabled' => false, 'isPhpEnabled' => false, 'isJavascriptEnabled' => false])->save($path);

        return $path;
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    public function markdown(array $payload): string
    {
        $md = "# {$this->mdEscape($payload['client']['company_name'])}\n\n";
        $md .= "Reference: {$payload['client']['reference']}  \nGenerated: {$payload['generated_at']}\n\n";
        foreach ($payload['sections'] as $section) {
            $md .= "## {$this->mdEscape($section['title'])}\n\n";
            if ($section['rows'] === []) {
                $md .= "_No information provided._\n\n";

                continue;
            }
            foreach ($section['rows'] as $i => $row) {
                if (count($section['rows']) > 1) {
                    $md .= '### '.($row['name'] ?? $row['title'] ?? $row['question'] ?? $row['normalized_value'] ?? $row['first_name'] ?? 'Item '.($i + 1))."\n\n";
                }
                foreach ($row as $key => $value) {
                    if ($value === null || $value === '' || $key === 'id') {
                        continue;
                    }
                    $label = ucfirst(str_replace(['_', '.'], [' ', ' › '], (string) $key));
                    $text = is_bool($value) ? ($value ? 'Yes' : 'No') : (string) $value;
                    $md .= str_contains($text, "\n") ? "**{$label}:**\n\n{$this->mdEscape($text)}\n\n" : "- **{$label}:** {$this->mdEscape($text)}\n";
                }
                $md .= "\n";
            }
        }

        return $md;
    }

    private function mdEscape(string $text): string
    {
        return str_replace(['<', '>'], ['&lt;', '&gt;'], $text);
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    private function text(array $payload): string
    {
        $out = mb_strtoupper($payload['client']['company_name'])."\nReference: {$payload['client']['reference']}\nGenerated: {$payload['generated_at']}\n\n";
        foreach ($payload['sections'] as $section) {
            $out .= str_repeat('=', 60)."\n".mb_strtoupper($section['title'])."\n".str_repeat('=', 60)."\n\n";
            if ($section['rows'] === []) {
                $out .= "No information provided.\n\n";
            }
            foreach ($section['rows'] as $row) {
                foreach ($row as $key => $value) {
                    if ($value === null || $value === '' || $key === 'id') {
                        continue;
                    }
                    $out .= ucfirst(str_replace(['_', '.'], [' ', ' > '], (string) $key)).': '.(is_bool($value) ? ($value ? 'Yes' : 'No') : $value)."\n";
                }
                $out .= str_repeat('-', 40)."\n";
            }
            $out .= "\n";
        }

        return $out;
    }

    /**
     * @param  array<string, mixed>  $payload
     * @param  array<int, string>  $formats
     * @param  array<int, array{name: string, path: string}>  $attachments
     */
    private function zip(array $payload, array $formats, array $attachments): string
    {
        $path = tempnam(sys_get_temp_dir(), 'rcexp');
        $zip = new ZipArchive;
        if ($zip->open($path, ZipArchive::OVERWRITE) !== true) {
            throw new RuntimeException('Could not create the export archive.');
        }
        $temps = [];
        if (in_array('json', $formats, true)) {
            $zip->addFromString('export.json', json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        }
        if (in_array('md', $formats, true)) {
            $zip->addFromString('export.md', $this->markdown($payload));
        }
        if (in_array('csv', $formats, true)) {
            foreach ($payload['sections'] as $key => $section) {
                $temps[] = $csv = $this->csv($section['rows']);
                $zip->addFile($csv, "csv/{$key}.csv");
            }
        }
        $used = [];
        foreach ($attachments as $attachment) {
            $name = preg_replace('/[^A-Za-z0-9._ -]/', '_', basename($attachment['name'])) ?: 'file';
            while (isset($used[$name])) {
                $name = '1-'.$name;
            }
            $used[$name] = true;
            $zip->addFile($attachment['path'], "files/{$name}");
        }
        $zip->close();
        foreach ($temps as $temp) {
            @unlink($temp);
        }

        return $path;
    }
}
