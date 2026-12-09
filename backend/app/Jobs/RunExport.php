<?php

namespace App\Jobs;

use App\Models\ExportFile;
use App\Models\ExportJob;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\Exports\ExportDataBuilder;
use App\Services\Exports\ExportRenderer;
use App\Services\SettingsService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Throwable;

class RunExport implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 900;

    public function __construct(public readonly string $exportJobId) {}

    public function handle(ExportDataBuilder $builder, ExportRenderer $renderer, AuditLogger $audit, SettingsService $settings): void
    {
        $job = ExportJob::with('client', 'requester')->findOrFail($this->exportJobId);
        if ($job->status === 'completed') {
            return;
        }
        $job->forceFill(['status' => 'processing', 'started_at' => now()])->save();
        $temps = [];

        try {
            /** @var User $user */
            $user = $job->requester;
            $client = $job->client;
            abort_if(! $user || ! $client, 422, 'The export can no longer be produced.');

            // Permissions are re-checked at generation time, not only at request time.
            $categories = $builder->allowedCategories($user, $client, $job->categories ?? []);
            $includeNotes = $job->include_internal_notes && $user->hasPermission('notes.view');
            $payload = $builder->build($client, $categories, $includeNotes, ['external_case_studies_only' => (bool) ($job->filters['external_case_studies_only'] ?? false)]);

            $attachments = [];
            if ($job->format === 'zip' && $job->include_attachments && $user->hasPermission('files.view')) {
                foreach ($client->files()->where('status', 'clean')->whereNull('archived_at')->limit(500)->get() as $file) {
                    $local = tempnam(sys_get_temp_dir(), 'rcatt');
                    $stream = Storage::disk($file->disk)->readStream($file->path);
                    if ($stream) {
                        file_put_contents($local, $stream);
                        $temps[] = $local;
                        $attachments[] = ['name' => $file->display_name, 'path' => $local];
                    }
                }
            }

            ['path' => $path, 'extension' => $extension] = $renderer->render($payload, $job->format, $attachments);
            $temps[] = $path;

            $filename = Str::slug($client->company_name).'-'.($job->department ? Str::slug($job->department).'-' : '').now()->format('Ymd-His').'.'.$extension;
            $disk = (string) config('app.uploads_disk', 'private');
            $relative = "exports/{$job->id}/".Str::ulid().'.'.$extension;
            Storage::disk($disk)->put($relative, fopen($path, 'rb'));

            ExportFile::create([
                'export_job_id' => $job->id,
                'disk' => $disk,
                'path' => $relative,
                'filename' => $filename,
                'mime_type' => ExportRenderer::MIME[$extension],
                'size' => filesize($path) ?: 0,
            ]);

            $days = max(1, (int) $settings->get('retention.export_file_days', 7));
            $job->forceFill(['status' => 'completed', 'completed_at' => now(), 'expires_at' => now()->addDays($days), 'error' => null])->save();
            $audit->user($user, 'export.completed', $job, ['format' => $job->format, 'categories' => $categories, 'notes' => $includeNotes], $client->id);
        } catch (Throwable $e) {
            report($e);
            $job->forceFill(['status' => 'failed', 'error' => 'The export could not be generated.'])->save();
        } finally {
            foreach ($temps as $temp) {
                @unlink($temp);
            }
        }
    }
}
