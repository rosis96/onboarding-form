<?php

namespace Database\Seeders;

use App\Models\Permission;
use App\Models\Role;
use App\Support\Permissions;
use Illuminate\Database\Seeder;

class RolePermissionSeeder extends Seeder
{
    /**
     * Upsert the permission catalogue and the default system roles.
     */
    public function run(): void
    {
        $ids = [];
        foreach (Permissions::definitions() as $key => $definition) {
            $permission = Permission::updateOrCreate(
                ['key' => $key],
                ['name' => $definition['name'], 'group' => $definition['group']],
            );
            $ids[$key] = $permission->id;
        }

        foreach (Permissions::roles() as $key => $definition) {
            $role = Role::updateOrCreate(
                ['key' => $key],
                [
                    'name' => $definition['name'],
                    'description' => $definition['description'],
                    'department' => $definition['department'],
                    'is_system' => true,
                ],
            );

            $role->permissions()->sync(array_values(array_intersect_key($ids, array_flip(array_unique($definition['permissions'])))));
        }
    }
}
