<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\IntegrationSetting;
use App\Models\UploadedFile;
use App\Services\AuditLogger;
use App\Services\Calendar\CalendarService;
use App\Services\Files\FileService;
use App\Services\SettingsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

class SettingsController extends Controller
{
    public function __construct(private readonly SettingsService $settings, private readonly AuditLogger $audit) {}

    public function index(): JsonResponse
    {
        return response()->json(['data' => $this->settings->all()]);
    }

    public function update(Request $request): JsonResponse
    {
        $rules = [
            'branding.company_name' => ['sometimes', 'string', 'max:120'],
            'branding.primary_color' => ['sometimes', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'branding.accent_color' => ['sometimes', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'branding.contact_email' => ['sometimes', 'nullable', 'email'],
            'general.default_timezone' => ['sometimes', 'timezone:all'],
            'general.default_currency' => ['sometimes', 'string', 'size:3'],
            'forms.default_onboarding_template_id' => ['sometimes', 'nullable', 'exists:form_templates,id'],
            'forms.default_infrastructure_template_id' => ['sometimes', 'nullable', 'exists:form_templates,id'],
            'forms.max_repeatable_items' => ['sometimes', 'integer', 'min:1', 'max:500'],
            'senders.require_photo' => ['sometimes', 'boolean'],
            'senders.require_authorization' => ['sometimes', 'boolean'],
            'calendar.default_meeting_duration' => ['sometimes', 'integer', 'min:5', 'max:480'],
            'calendar.default_platform' => ['sometimes', 'string', 'max:100'],
            'files.max_upload_mb' => ['sometimes', 'integer', 'min:1', 'max:25'],
            'files.allowed_extensions' => ['sometimes', 'array'],
            'files.allowed_extensions.*' => [Rule::in(array_keys(FileService::MIME_MAP))],
            'files.allow_zip' => ['sometimes', 'boolean'],
            'security.link_expiration_days' => ['sometimes', 'integer', 'min:0', 'max:3650'],
            'security.form_session_hours' => ['sometimes', 'integer', 'min:1', 'max:168'],
            'security.require_admin_2fa' => ['sometimes', 'boolean'],
            'reminders.enabled' => ['sometimes', 'boolean'],
            'reminders.first_after_days' => ['sometimes', 'integer', 'min:1', 'max:60'],
            'reminders.frequency_days' => ['sometimes', 'integer', 'min:1', 'max:60'],
            'reminders.max_count' => ['sometimes', 'integer', 'min:0', 'max:20'],
            'notifications.sender_name' => ['sometimes', 'string', 'max:120'],
            'notifications.reply_to' => ['sometimes', 'nullable', 'email'],
            'notifications.admin_recipients' => ['sometimes', 'array', 'max:20'],
            'notifications.admin_recipients.*' => ['email'],
            'retention.audit_log_days' => ['sometimes', 'integer', 'min:30', 'max:3650'],
            'retention.export_file_days' => ['sometimes', 'integer', 'min:1', 'max:90'],
            'retention.archived_client_days' => ['sometimes', 'integer', 'min:0', 'max:3650'],
        ];
        // Keys contain dots; validate against an un-nested copy.
        $input = $request->input('settings', []);
        abort_unless(is_array($input), 422, 'Settings must be an object.');
        $nested = [];
        foreach ($input as $key => $value) {
            data_set($nested, $key, $value);
        }
        $validated = Validator::make($nested, $rules)->validate();
        $flat = array_intersect_key($input, $rules);
        unset($validated);

        $this->settings->update($flat, $request->user());
        $this->audit->user($request->user(), 'settings.updated', 'settings', ['keys' => array_keys($flat)]);

        return response()->json(['data' => $this->settings->all()]);
    }

    public function uploadLogo(Request $request, FileService $files): JsonResponse
    {
        $request->validate(['file' => ['required', 'file']]);
        $file = $files->store($request->file('file'), null, 'logo', 'user', $request->user()->id, null, 'branding_logo', ['png', 'jpg', 'jpeg', 'webp'], 5);
        $this->settings->update(['branding.logo_file_id' => $file->id], $request->user());
        $this->audit->user($request->user(), 'settings.logo_updated', $file);

        return response()->json(['data' => $this->settings->all()]);
    }

    /**
     * Public branding logo (shown on client forms and login). Only the configured logo file can be served.
     */
    public function logo(FileService $files): StreamedResponse
    {
        $id = $this->settings->get('branding.logo_file_id');
        $file = $id ? UploadedFile::whereNull('client_id')->where('category', 'logo')->find($id) : null;
        abort_unless($file && $file->status === 'clean', 404);

        return $files->download($file, true);
    }

    public function integrations(CalendarService $calendars): JsonResponse
    {
        $settings = IntegrationSetting::all()->keyBy('provider');

        return response()->json(['data' => collect($calendars->availability())->map(function ($provider) use ($settings) {
            $setting = $settings[$provider['key']] ?? null;
            $secrets = $setting?->secrets ?? [];

            return $provider + [
                'environment' => $setting?->environment ?? 'production',
                'client_id' => $setting?->config['client_id'] ?? null,
                'tenant' => $setting?->config['tenant'] ?? null,
                'has_client_secret' => ! empty($secrets['client_secret']) || ! empty(config("services.{$provider['key']}.client_secret")),
                'has_webhook_key' => ! empty($secrets['webhook_signing_key']) || ! empty(config("services.{$provider['key']}.webhook_signing_key")),
                'configured_via_env' => ! empty(config("services.{$provider['key']}.client_id")),
                'redirect_uri' => $calendars->redirectUri($provider['key']),
                'webhook_url' => $provider['key'] === 'calendly' ? rtrim((string) config('app.frontend_url'), '/').'/api/v1/webhooks/calendly' : null,
            ];
        })->values()]);
    }

    /**
     * Store OAuth client credentials. Secrets are encrypted at rest and never returned.
     */
    public function updateIntegration(Request $request, string $provider): JsonResponse
    {
        abort_unless(in_array($provider, ['calendly', 'google', 'microsoft'], true), 404);
        $data = $request->validate([
            'is_enabled' => ['sometimes', 'boolean'],
            'environment' => ['sometimes', Rule::in(['test', 'production'])],
            'client_id' => ['sometimes', 'nullable', 'string', 'max:500'],
            'client_secret' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'webhook_signing_key' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'tenant' => ['sometimes', 'nullable', 'string', 'max:100', 'regex:/^[A-Za-z0-9.\-]+$/'],
        ]);

        $setting = IntegrationSetting::firstOrNew(['provider' => $provider]);
        $config = $setting->config ?? [];
        $secrets = $setting->secrets ?? [];
        foreach (['client_id', 'tenant'] as $key) {
            if (array_key_exists($key, $data)) {
                $config[$key] = $data[$key];
            }
        }
        foreach (['client_secret', 'webhook_signing_key'] as $key) {
            if (! empty($data[$key])) {
                $secrets[$key] = $data[$key];
            }
        }
        $setting->fill([
            'is_enabled' => $data['is_enabled'] ?? $setting->is_enabled ?? false,
            'environment' => $data['environment'] ?? $setting->environment ?? 'production',
            'config' => $config,
            'updated_by' => $request->user()->id,
        ]);
        $setting->secrets = $secrets;
        $setting->save();
        $this->audit->user($request->user(), 'integration.settings_updated', 'integration:'.$provider, ['fields' => array_keys(array_diff_key($data, ['client_secret' => 1, 'webhook_signing_key' => 1])), 'secret_changed' => ! empty($data['client_secret'])]);

        return $this->integrations(app(CalendarService::class));
    }
}
