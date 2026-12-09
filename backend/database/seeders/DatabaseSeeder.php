<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    /**
     * Seed reference data. Fictional demo data is only added in the local environment.
     */
    public function run(): void
    {
        $this->call([
            RolePermissionSeeder::class,
            SettingsSeeder::class,
            ReplyScenarioTemplateSeeder::class,
            ReadinessChecklistSeeder::class,
            FormTemplateSeeder::class,
        ]);

        if (app()->environment('local') && filter_var(env('SEED_DEMO', true), FILTER_VALIDATE_BOOLEAN)) {
            $this->call(DemoSeeder::class);
        }
    }
}
