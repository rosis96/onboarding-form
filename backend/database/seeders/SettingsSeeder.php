<?php

namespace Database\Seeders;

use App\Models\ApplicationSetting;
use App\Models\IntegrationSetting;
use App\Services\SettingsService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Cache;

class SettingsSeeder extends Seeder
{
    /**
     * Insert default application settings and disabled integration rows (never overwrites).
     */
    public function run(): void
    {
        foreach (SettingsService::defaults() as $key => $definition) {
            ApplicationSetting::firstOrCreate(['key' => $key], ['group' => $definition['group'], 'value' => $definition['value']]);
        }

        foreach (['calendly', 'google', 'microsoft'] as $provider) {
            IntegrationSetting::firstOrCreate(
                ['provider' => $provider],
                ['is_enabled' => false, 'environment' => 'test', 'config' => []],
            );
        }

        Cache::forget('application_settings.v1');
    }
}
