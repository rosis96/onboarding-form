<?php

namespace App\Support;

use Generator;
use Illuminate\Validation\ValidationException;
use PhpOffice\PhpSpreadsheet\Reader\Xlsx;

/**
 * Streams rows from CSV and XLSX files without loading whole files into memory (CSV) and with
 * data-only reading (XLSX). All values are returned as trimmed UTF-8 strings.
 */
class SpreadsheetReader
{
    /**
     * @return array{0: array<int, string>, 1: array<int, array<int, string>>, 2: int} headers, sample rows, data row count
     */
    public function inspect(string $path, string $extension, int $sampleSize = 20): array
    {
        $headers = [];
        $sample = [];
        $count = 0;
        foreach ($this->rows($path, $extension, false) as $index => $row) {
            if ($index === 0) {
                $headers = array_map(fn ($h, $i) => $h !== '' ? $h : 'Column '.($i + 1), $row, array_keys($row));

                continue;
            }
            $count++;
            if (count($sample) < $sampleSize) {
                $sample[] = $row;
            }
        }

        if ($headers === []) {
            throw ValidationException::withMessages(['file' => 'The file is empty.']);
        }

        return [$headers, $sample, $count];
    }

    /**
     * @return Generator<int, array<int, string>>
     */
    public function rows(string $path, string $extension, bool $skipHeader = true): Generator
    {
        $generator = $extension === 'xlsx' ? $this->xlsxRows($path) : $this->csvRows($path);
        $index = 0;
        foreach ($generator as $row) {
            if ($skipHeader && $index === 0) {
                $index++;

                continue;
            }
            if (count(array_filter($row, fn ($v) => $v !== '')) === 0) {
                continue;
            }
            yield $index++ => $row;
        }
    }

    /**
     * @return Generator<int, array<int, string>>
     */
    private function csvRows(string $path): Generator
    {
        $handle = fopen($path, 'rb');
        if ($handle === false) {
            return;
        }

        $firstLine = (string) fgets($handle);
        rewind($handle);
        $delimiter = $this->detectDelimiter($firstLine);
        $isUtf8 = true;

        while (($row = fgetcsv($handle, 0, $delimiter, '"', '')) !== false) {
            if ($row === [null]) {
                continue;
            }
            yield array_map(function ($value) use (&$isUtf8) {
                $value = (string) $value;
                $value = preg_replace('/^\xEF\xBB\xBF/', '', $value) ?? $value;
                if (! mb_check_encoding($value, 'UTF-8')) {
                    $value = mb_convert_encoding($value, 'UTF-8', 'Windows-1252');
                }

                return trim($value);
            }, $row);
        }
        fclose($handle);
    }

    /**
     * @return Generator<int, array<int, string>>
     */
    private function xlsxRows(string $path): Generator
    {
        $reader = new Xlsx;
        $reader->setReadDataOnly(true);
        $reader->setReadEmptyCells(false);
        $sheet = $reader->load($path)->getActiveSheet();
        $highestColumn = $sheet->getHighestDataColumn();

        foreach ($sheet->getRowIterator() as $row) {
            $values = $sheet->rangeToArray('A'.$row->getRowIndex().':'.$highestColumn.$row->getRowIndex(), null, true, false, false)[0] ?? [];
            yield array_map(fn ($v) => trim((string) $v), $values);
        }
    }

    private function detectDelimiter(string $line): string
    {
        $counts = [',' => substr_count($line, ','), ';' => substr_count($line, ';'), "\t" => substr_count($line, "\t"), '|' => substr_count($line, '|')];
        arsort($counts);

        return (string) array_key_first($counts);
    }
}
