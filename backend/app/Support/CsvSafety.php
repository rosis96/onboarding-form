<?php

namespace App\Support;

/**
 * Protects CSV/XLSX exports against spreadsheet formula injection (CWE-1236).
 * Any cell beginning with =, +, -, @, tab or carriage return is prefixed with an apostrophe.
 */
final class CsvSafety
{
    public static function cell(mixed $value): string
    {
        if (is_bool($value)) {
            return $value ? 'yes' : 'no';
        }
        if (is_array($value)) {
            $value = implode(', ', array_map(fn ($v) => is_scalar($v) ? (string) $v : json_encode($v), $value));
        }
        $string = (string) $value;

        if ($string !== '' && in_array($string[0], ['=', '+', '-', '@', "\t", "\r"], true) && ! is_numeric($string)) {
            return "'".$string;
        }

        return $string;
    }

    /**
     * @param  array<int|string, mixed>  $row
     * @return array<int, string>
     */
    public static function row(array $row): array
    {
        return array_values(array_map(self::cell(...), $row));
    }
}
