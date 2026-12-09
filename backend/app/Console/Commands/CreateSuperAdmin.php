<?php

namespace App\Console\Commands;

use App\Models\Role;
use App\Models\User;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rules\Password;

#[Signature('revcadence:create-admin {email : Email address} {--name= : Display name}')]
#[Description('Create (or promote) a Super Admin account. The password is entered interactively and never echoed.')]
class CreateSuperAdmin extends Command
{
    public function handle(): int
    {
        $email = mb_strtolower(trim((string) $this->argument('email')));
        $name = (string) ($this->option('name') ?: $this->ask('Full name', explode('@', $email)[0]));
        $role = Role::where('key', 'super_admin')->first();
        if (! $role) {
            $this->error('Roles are not seeded. Run: php artisan db:seed --class=RolePermissionSeeder');

            return self::FAILURE;
        }

        $user = User::withTrashed()->where('email', $email)->first();
        if (! $user) {
            $password = (string) $this->secret('Password (min 12 characters, mixed case and a number)');
            $validator = Validator::make(['email' => $email, 'password' => $password], [
                'email' => ['required', 'email'],
                'password' => ['required', Password::defaults()],
            ]);
            if ($validator->fails()) {
                foreach ($validator->errors()->all() as $error) {
                    $this->error($error);
                }

                return self::FAILURE;
            }
            $user = User::create(['name' => $name, 'email' => $email, 'password' => $password, 'is_active' => true]);
            $user->forceFill(['email_verified_at' => now(), 'password_changed_at' => now()])->save();
        } else {
            $user->restore();
            $user->forceFill(['is_active' => true])->save();
        }

        $user->roles()->syncWithoutDetaching([$role->id]);
        $user->flushPermissionCache();
        $this->info("Super Admin ready: {$email}");

        return self::SUCCESS;
    }
}
