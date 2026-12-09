<?php

namespace Database\Seeders;

use App\Models\Role;
use App\Models\User;
use Illuminate\Database\Seeder;
use RuntimeException;

/**
 * Seeds the end-to-end test environment: reference data plus one Super Admin whose credentials come
 * from E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD. Refuses to run in production.
 */
class E2eSeeder extends Seeder
{
    public function run(): void
    {
        if (app()->isProduction()) {
            throw new RuntimeException('The E2E seeder must never run in production.');
        }

        $email = getenv('E2E_ADMIN_EMAIL') ?: 'e2e.admin@revcadence.test';
        $password = getenv('E2E_ADMIN_PASSWORD');
        if (! $password) {
            throw new RuntimeException('Set E2E_ADMIN_PASSWORD to seed the end-to-end admin account.');
        }

        $this->call([
            RolePermissionSeeder::class,
            SettingsSeeder::class,
            ReplyScenarioTemplateSeeder::class,
            ReadinessChecklistSeeder::class,
            FormTemplateSeeder::class,
        ]);

        $user = User::updateOrCreate(
            ['email' => $email],
            ['name' => 'E2E Admin', 'password' => $password, 'is_active' => true],
        );
        $user->forceFill(['email_verified_at' => now(), 'password_changed_at' => now()])->save();
        $user->roles()->syncWithoutDetaching([Role::where('key', 'super_admin')->value('id')]);
        $user->flushPermissionCache();
    }
}
