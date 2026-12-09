<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{{ $payload['client']['company_name'] }}</title>
<style>
    body { font-family: DejaVu Sans, sans-serif; font-size: 10px; color: #18181b; }
    h1 { font-size: 18px; margin: 0 0 4px; }
    h2 { font-size: 13px; margin: 18px 0 6px; padding-bottom: 3px; border-bottom: 1px solid #e4e4e7; }
    .meta { color: #71717a; margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 8px; page-break-inside: auto; }
    td { border: 1px solid #e4e4e7; padding: 3px 5px; vertical-align: top; }
    td.k { width: 30%; background: #fafafa; color: #52525b; }
    .empty { color: #a1a1aa; font-style: italic; }
    .pre { white-space: pre-wrap; }
</style>
</head>
<body>
<h1>{{ $payload['client']['company_name'] }}</h1>
<div class="meta">Reference {{ $payload['client']['reference'] }} · Generated {{ $payload['generated_at'] }}</div>
@foreach ($payload['sections'] as $section)
    <h2>{{ $section['title'] }}</h2>
    @if (empty($section['rows']))
        <p class="empty">No information provided.</p>
    @endif
    @foreach (array_slice($section['rows'], 0, 2000) as $row)
        <table>
            @foreach ($row as $key => $value)
                @continue($value === null || $value === '' || $key === 'id')
                <tr>
                    <td class="k">{{ ucfirst(str_replace(['_', '.'], [' ', ' › '], (string) $key)) }}</td>
                    <td class="pre">{{ is_bool($value) ? ($value ? 'Yes' : 'No') : (string) $value }}</td>
                </tr>
            @endforeach
        </table>
    @endforeach
    @if (count($section['rows']) > 2000)
        <p class="empty">{{ count($section['rows']) - 2000 }} more rows omitted from the PDF. Use CSV or XLSX for the complete list.</p>
    @endif
@endforeach
</body>
</html>
