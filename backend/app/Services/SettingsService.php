<?php

namespace App\Services;

use App\Models\ApplicationSetting;
use App\Models\User;
use Illuminate\Support\Facades\Cache;

/**
 * Database-backed application settings that can change without redeployment.
 */
class SettingsService
{
    private const CACHE_KEY = 'application_settings.v1';

    /**
     * Default values; also defines the set of recognised settings and their groups.
     *
     * @return array<string, array{group: string, value: mixed}>
     */
    public static function defaults(): array
    {
        return [
            'branding.company_name' => ['group' => 'branding', 'value' => 'Revcadence'],
            'branding.logo_file_id' => ['group' => 'branding', 'value' => null],
            'branding.primary_color' => ['group' => 'branding', 'value' => '#18181B'],
            'branding.accent_color' => ['group' => 'branding', 'value' => '#2563EB'],
            'branding.contact_email' => ['group' => 'branding', 'value' => null],
            'general.default_timezone' => ['group' => 'general', 'value' => 'UTC'],
            'general.default_currency' => ['group' => 'general', 'value' => 'USD'],
            'forms.default_onboarding_template_id' => ['group' => 'forms', 'value' => null],
            'forms.default_infrastructure_template_id' => ['group' => 'forms', 'value' => null],
            'forms.max_repeatable_items' => ['group' => 'forms', 'value' => 50],
            'senders.require_photo' => ['group' => 'senders', 'value' => true],
            'senders.require_authorization' => ['group' => 'senders', 'value' => true],
            'calendar.default_meeting_duration' => ['group' => 'calendar', 'value' => 30],
            'calendar.default_platform' => ['group' => 'calendar', 'value' => 'Google Meet'],
            'files.max_upload_mb' => ['group' => 'files', 'value' => 20],
            'files.allowed_extensions' => ['group' => 'files', 'value' => ['jpg', 'jpeg', 'png', 'webp', 'pdf', 'csv', 'xlsx', 'docx', 'pptx', 'txt']],
            'files.allow_zip' => ['group' => 'files', 'value' => false],
            'security.link_expiration_days' => ['group' => 'security', 'value' => 0],
            'security.form_session_hours' => ['group' => 'security', 'value' => 12],
            'security.require_admin_2fa' => ['group' => 'security', 'value' => false],
            'reminders.enabled' => ['group' => 'reminders', 'value' => true],
            'reminders.first_after_days' => ['group' => 'reminders', 'value' => 3],
            'reminders.frequency_days' => ['group' => 'reminders', 'value' => 4],
            'reminders.max_count' => ['group' => 'reminders', 'value' => 3],
            'notifications.sender_name' => ['group' => 'notifications', 'value' => 'Revcadence'],
            'notifications.reply_to' => ['group' => 'notifications', 'value' => null],
            'notifications.admin_recipients' => ['group' => 'notifications', 'value' => []],
            'retention.audit_log_days' => ['group' => 'retention', 'value' => 730],
            'retention.export_file_days' => ['group' => 'retention', 'value' => 7],
            'retention.archived_client_days' => ['group' => 'retention', 'value' => 0],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function all(): array
    {
        return Cache::remember(self::CACHE_KEY, 300, function () {
            $values = array_map(fn ($d) => $d['value'], self::defaults());
            foreach (ApplicationSetting::all() as $setting) {
                $values[$setting->key] = $setting->value;
            }

            return $values;
        });
    }

    public function get(string $key, mixed $default = null): mixed
    {
        return $this->all()[$key] ?? $default;
    }

    /**
     * @param  array<string, mixed>  $values
     */
    public function update(array $values, ?User $user = null): void
    {
        $defaults = self::defaults();
        foreach ($values as $key => $value) {
            if (! isset($defaults[$key])) {
                continue;
            }
            ApplicationSetting::updateOrCreate(
                ['key' => $key],
                ['group' => $defaults[$key]['group'], 'value' => $value, 'updated_by' => $user?->id],
            );
        }
        Cache::forget(self::CACHE_KEY);
    }

    /**
     * Public branding values safe to expose to client-facing forms.
     *
     * @return array<string, mixed>
     */
    public function branding(): array
    {
        $all = $this->all();

        return [
            'company_name' => $all['branding.company_name'],
            'primary_color' => $all['branding.primary_color'],
            'accent_color' => $all['branding.accent_color'],
            'contact_email' => $all['branding.contact_email'],
            'has_logo' => ! empty($all['branding.logo_file_id']),
        ];
    }
}
