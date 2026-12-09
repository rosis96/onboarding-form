<?php

namespace App\Services\Files;

use App\Models\Client;
use App\Models\FileRelationship;
use App\Models\UploadedFile;
use App\Services\SettingsService;
use Illuminate\Http\UploadedFile as HttpUploadedFile;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

/**
 * Secure file storage: extension + MIME verification, safe names, private storage,
 * malware scanning with quarantine, and image re-encoding (strips metadata/polyglots).
 */
class FileService
{
    /** Allowed MIME types per extension, verified against the actual file contents. */
    public const MIME_MAP = [
        'jpg' => ['image/jpeg'],
        'jpeg' => ['image/jpeg'],
        'png' => ['image/png'],
        'webp' => ['image/webp'],
        'pdf' => ['application/pdf'],
        'csv' => ['text/csv', 'text/plain', 'application/csv', 'text/x-csv', 'application/vnd.ms-excel'],
        'txt' => ['text/plain'],
        'xlsx' => ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/zip', 'application/octet-stream'],
        'docx' => ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/zip', 'application/octet-stream'],
        'pptx' => ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/zip', 'application/octet-stream'],
        'zip' => ['application/zip', 'application/x-zip-compressed'],
    ];

    public const CATEGORIES = [
        'general', 'logo', 'sender_photo', 'case_study', 'brand_guidelines', 'sales_deck', 'brochure', 'previous_campaign',
        'product_documentation', 'marketing', 'pitch', 'icp_documentation', 'blocklist', 'lead_list', 'business_document', 'other',
    ];

    public function __construct(private readonly SettingsService $settings) {}

    public function disk(): string
    {
        return (string) config('app.uploads_disk', 'private');
    }

    /**
     * @param  array<int, string>|null  $allowedExtensions  Further restrict accepted types (e.g. images only).
     */
    public function store(
        HttpUploadedFile $upload,
        ?Client $client,
        string $category,
        string $uploaderType,
        ?string $uploaderId,
        ?string $formInstanceId = null,
        ?string $fieldKey = null,
        ?array $allowedExtensions = null,
        ?int $maxMb = null,
    ): UploadedFile {
        if (! $upload->isValid()) {
            throw ValidationException::withMessages(['file' => 'The upload failed. Please try again.']);
        }

        $extension = strtolower($upload->getClientOriginalExtension());
        $allowed = array_map('strtolower', (array) $this->settings->get('files.allowed_extensions', []));
        if ($this->settings->get('files.allow_zip', false)) {
            $allowed[] = 'zip';
        }
        if ($allowedExtensions !== null) {
            $allowed = array_intersect($allowed, array_map('strtolower', $allowedExtensions));
        }
        if (! in_array($extension, $allowed, true) || ! isset(self::MIME_MAP[$extension])) {
            throw ValidationException::withMessages(['file' => 'This file type is not allowed. Allowed: '.implode(', ', array_unique($allowed)).'.']);
        }

        $limitMb = min($maxMb ?? PHP_INT_MAX, (int) $this->settings->get('files.max_upload_mb', 20));
        if ($upload->getSize() > $limitMb * 1024 * 1024) {
            throw ValidationException::withMessages(['file' => "Files may be at most {$limitMb} MB."]);
        }

        $detected = (new \finfo(FILEINFO_MIME_TYPE))->file($upload->getRealPath()) ?: 'application/octet-stream';
        if (! in_array($detected, self::MIME_MAP[$extension], true)) {
            throw ValidationException::withMessages(['file' => 'The file contents do not match its extension.']);
        }

        $path = $upload->getRealPath();
        $metadata = [];
        if (in_array($extension, ['jpg', 'jpeg', 'png', 'webp'], true)) {
            [$path, $metadata] = $this->sanitizeImage($upload->getRealPath(), $extension);
        }

        $id = (string) Str::ulid();
        $storagePath = ($client ? "clients/{$client->id}" : 'system').'/'.now()->format('Y/m')."/{$id}.{$extension}";
        $stream = fopen($path, 'rb');
        Storage::disk($this->disk())->put($storagePath, $stream);
        if (is_resource($stream)) {
            fclose($stream);
        }

        $file = new UploadedFile([
            'disk' => $this->disk(),
            'path' => $storagePath,
            'original_name' => $this->safeDisplayName($upload->getClientOriginalName()),
            'display_name' => $this->safeDisplayName($upload->getClientOriginalName()),
            'mime_type' => $detected,
            'extension' => $extension,
            'size' => filesize($path) ?: $upload->getSize(),
            'checksum' => hash_file('sha256', $path),
            'category' => in_array($category, self::CATEGORIES, true) ? $category : 'general',
            'status' => 'pending_scan',
            'form_instance_id' => $formInstanceId,
            'field_key' => $fieldKey,
            'uploaded_by_type' => $uploaderType,
            'uploaded_by_id' => $uploaderId,
            'metadata' => $metadata,
        ]);
        $file->id = $id;
        $file->client_id = $client?->id;
        $file->save();

        $this->scan($file, $path);

        return $file->refresh();
    }

    /**
     * Re-encode images with GD: drops EXIF/GPS metadata and any appended payloads.
     *
     * @return array{0: string, 1: array<string, mixed>}
     */
    private function sanitizeImage(string $path, string $extension): array
    {
        $info = @getimagesize($path);
        if ($info === false || $info[0] < 1 || $info[1] < 1 || $info[0] * $info[1] > 40_000_000) {
            throw ValidationException::withMessages(['file' => 'This image could not be read.']);
        }

        $image = match ($extension) {
            'png' => @imagecreatefrompng($path),
            'webp' => @imagecreatefromwebp($path),
            default => @imagecreatefromjpeg($path),
        };
        if ($image === false) {
            throw ValidationException::withMessages(['file' => 'This image could not be processed.']);
        }

        $target = tempnam(sys_get_temp_dir(), 'rcimg');
        match ($extension) {
            'png' => (function () use ($image, $target) {
                imagesavealpha($image, true);
                imagepng($image, $target, 6);
            })(),
            'webp' => imagewebp($image, $target, 88),
            default => imagejpeg($image, $target, 90),
        };
        imagedestroy($image);

        return [$target, ['width' => $info[0], 'height' => $info[1]]];
    }

    public function scan(UploadedFile $file, ?string $localPath = null): void
    {
        $scanner = $this->scanner();
        $path = $localPath;
        $temp = null;
        if ($path === null) {
            $temp = tempnam(sys_get_temp_dir(), 'rcscan');
            file_put_contents($temp, Storage::disk($file->disk)->get($file->path));
            $path = $temp;
        }

        try {
            [$clean, $detail] = $scanner->scan($path);
        } catch (Throwable $e) {
            Log::warning('File scan failed', ['file_id' => $file->id, 'error' => $e->getMessage()]);
            $file->forceFill(['status' => 'pending_scan', 'scan_result' => 'Scan failed; retry pending.'])->save();

            return;
        } finally {
            if ($temp) {
                @unlink($temp);
            }
        }

        if ($clean === false) {
            $quarantinePath = 'quarantine/'.basename($file->path);
            Storage::disk($file->disk)->move($file->path, $quarantinePath);
            $file->forceFill(['status' => 'quarantined', 'path' => $quarantinePath, 'scanned_at' => now(), 'scan_result' => $detail])->save();

            throw ValidationException::withMessages(['file' => 'This file was blocked by our security scan.']);
        }

        $file->forceFill(['status' => 'clean', 'scanned_at' => $clean === true ? now() : null, 'scan_result' => $detail])->save();
    }

    private function scanner(): MalwareScanner
    {
        return match (config('app.malware_scanner')) {
            'clamav' => new ClamAvScanner((string) config('app.clamav.host'), (int) config('app.clamav.port')),
            default => new NullScanner,
        };
    }

    public function replace(UploadedFile $file, HttpUploadedFile $upload, string $uploaderType, ?string $uploaderId): UploadedFile
    {
        $new = $this->store($upload, $file->client, $file->category, $uploaderType, $uploaderId, $file->form_instance_id, $file->field_key, [$file->extension, ...($file->isImage() ? ['jpg', 'jpeg', 'png', 'webp'] : [])]);
        FileRelationship::where('uploaded_file_id', $file->id)->update(['uploaded_file_id' => $new->id]);
        $file->forceFill(['archived_at' => now()])->save();
        $file->delete();

        return $new;
    }

    public function download(UploadedFile $file, bool $inline = false): StreamedResponse
    {
        abort_unless($file->isAvailable() || $file->status === 'pending_scan' && config('app.malware_scanner') === 'none', 423, 'This file is not available.');

        $disposition = $inline && $file->isImage() ? 'inline' : 'attachment';

        return Storage::disk($file->disk)->download($file->path, $file->display_name, [
            'Content-Type' => $file->mime_type,
            'Content-Disposition' => $disposition.'; filename="'.addcslashes($file->display_name, '"\\').'"',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
            'Cache-Control' => 'private, no-store',
        ]);
    }

    /**
     * Short-lived signed URL for authorized previews and downloads.
     */
    public function temporaryUrl(UploadedFile $file, bool $inline = false, int $minutes = 5): string
    {
        $disk = Storage::disk($file->disk);
        if ($file->disk === 's3') {
            return $disk->temporaryUrl($file->path, now()->addMinutes($minutes), [
                'ResponseContentDisposition' => ($inline ? 'inline' : 'attachment').'; filename="'.$file->display_name.'"',
            ]);
        }

        $signed = URL::temporarySignedRoute('files.signed', now()->addMinutes($minutes), ['file' => $file->id, 'inline' => $inline ? 1 : 0], absolute: false);

        // Served through the frontend origin (same-site proxy).
        return $signed;
    }

    public function safeDisplayName(string $name): string
    {
        $name = basename(str_replace('\\', '/', $name));
        $name = preg_replace('/[^\pL\pN\s._()-]+/u', '_', $name) ?? 'file';
        $name = trim($name, ". \t\n\r\0\x0B");

        return mb_substr($name === '' ? 'file' : $name, 0, 200);
    }

    /**
     * @return array<string, mixed>
     */
    public function present(UploadedFile $file, bool $withUrls = true): array
    {
        return [
            'id' => $file->id,
            'name' => $file->display_name,
            'original_name' => $file->original_name,
            'mime_type' => $file->mime_type,
            'extension' => $file->extension,
            'size' => $file->size,
            'category' => $file->category,
            'status' => $file->status,
            'is_image' => $file->isImage(),
            'field_key' => $file->field_key,
            'uploaded_by_type' => $file->uploaded_by_type,
            'metadata' => $file->metadata,
            'created_at' => $file->created_at?->toIso8601String(),
            'archived_at' => $file->archived_at?->toIso8601String(),
            'preview_url' => $withUrls && $file->isImage() && $file->status !== 'quarantined' ? $this->temporaryUrl($file, true, 30) : null,
        ];
    }
}
