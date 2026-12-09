<?php

namespace App\Console\Commands;

use App\Models\AuditLog;
use App\Models\ClientFormSession;
use App\Models\ExportJob;
use App\Services\SettingsService;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;

#[Signature('revcadence:prune')]
#[Description('Apply retention settings: expired exports, stale form sessions and old audit logs.')]
class PruneExpiredData extends Command
{
    public function handle(SettingsService $settings): int
    {
        $exports = 0;
        ExportJob::where('expires_at', '<', now())->with('files')->chunkById(100, function ($jobs) use (&$exports) {
            foreach ($jobs as $job) {
                foreach ($job->files as $file) {
                    Storage::disk($file->disk)->delete($file->path);
                }
                $job->delete();
                $exports++;
            }
        });

        $sessions = ClientFormSession::where('expires_at', '<', now()->subDays(30))->delete();

        $days = (int) $settings->get('retention.audit_log_days', 730);
        $logs = $days > 0 ? AuditLog::where('created_at', '<', now()->subDays($days))->delete() : 0;

        $this->info("Pruned {$exports} exports, {$sessions} form sessions, {$logs} audit log entries.");

        return self::SUCCESS;
    }
}
