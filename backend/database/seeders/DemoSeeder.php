<?php

namespace Database\Seeders;

use App\Models\Client;
use App\Models\Role;
use App\Models\User;
use App\Services\ClientService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

/**
 * Fictional demonstration data for local development only. Never run in production.
 */
class DemoSeeder extends Seeder
{
    public function run(ClientService $clients): void
    {
        if (! app()->environment('local', 'testing')) {
            $this->command?->warn('DemoSeeder skipped: only available in local/testing environments.');

            return;
        }

        $password = env('DEMO_USER_PASSWORD') ?: Str::password(16);

        $users = [
            ['name' => 'Demo Admin', 'email' => 'demo.admin@revcadence.test', 'role' => 'super_admin', 'department' => null],
            ['name' => 'Alex Morgan', 'email' => 'alex.morgan@revcadence.test', 'role' => 'account_manager', 'department' => 'account_management'],
            ['name' => 'Sam Rivera', 'email' => 'sam.rivera@revcadence.test', 'role' => 'copywriting', 'department' => 'copywriting'],
        ];

        $created = [];
        foreach ($users as $definition) {
            $user = User::firstOrCreate(
                ['email' => $definition['email']],
                ['name' => $definition['name'], 'password' => $password, 'department' => $definition['department'], 'is_active' => true],
            );
            $role = Role::where('key', $definition['role'])->first();
            if ($role) {
                $user->roles()->syncWithoutDetaching([$role->id => ['created_at' => now()]]);
            }
            $created[$definition['role']] = $user;
        }

        if ($created['super_admin']->wasRecentlyCreated) {
            $this->command?->info("Demo users created ({$users[0]['email']}, {$users[1]['email']}, {$users[2]['email']}) with password: {$password}");
        }

        $demoClients = [
            ['company_name' => 'Northwind Analytics (Demo)', 'website' => 'https://northwind-analytics.example', 'industry' => 'B2B SaaS', 'primary_contact_name' => 'Jordan Lee', 'primary_contact_email' => 'jordan.lee@northwind-analytics.example'],
            ['company_name' => 'Brightline Logistics (Demo)', 'website' => 'https://brightline-logistics.example', 'industry' => 'Logistics', 'primary_contact_name' => 'Priya Shah', 'primary_contact_email' => 'priya.shah@brightline-logistics.example'],
            ['company_name' => 'Cedar & Pine Consulting (Demo)', 'website' => 'https://cedarpine-consulting.example', 'industry' => 'Management consulting', 'primary_contact_name' => 'Chris Novak', 'primary_contact_email' => 'chris.novak@cedarpine-consulting.example'],
        ];

        foreach ($demoClients as $data) {
            if (Client::withTrashed()->where('company_name', $data['company_name'])->exists()) {
                continue;
            }

            $result = $clients->create($data + [
                'account_manager_id' => $created['account_manager']->id,
                'is_demo' => true,
                'internal_notes' => 'Fictional demonstration client for local development.',
            ], $created['super_admin']);

            $this->command?->line("  {$data['company_name']}: onboarding {$result['links']['onboarding']}");
            $this->command?->line("  {$data['company_name']}: infrastructure {$result['links']['infrastructure']}");
        }
    }
}
