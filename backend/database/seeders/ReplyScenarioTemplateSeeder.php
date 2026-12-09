<?php

namespace Database\Seeders;

use App\Models\ReplyScenarioTemplate;
use Database\Seeders\Data\ReplyScenarios;
use Illuminate\Database\Seeder;

class ReplyScenarioTemplateSeeder extends Seeder
{
    /**
     * Upsert the default reply-handling and meeting scenarios by key.
     */
    public function run(): void
    {
        foreach (['reply' => ReplyScenarios::reply(), 'meeting' => ReplyScenarios::meeting()] as $kind => $scenarios) {
            foreach ($scenarios as $position => $scenario) {
                ReplyScenarioTemplate::updateOrCreate(
                    ['key' => $scenario['key']],
                    [
                        'kind' => $kind,
                        'title' => $scenario['title'],
                        'example_message' => $scenario['example_message'] ?: null,
                        'default_handling_method' => $scenario['default_handling_method'],
                        'guidance' => $scenario['guidance'] ?? null,
                        'is_essential' => $scenario['is_essential'],
                        'enforces_suppression' => $scenario['enforces_suppression'] ?? false,
                        'is_active' => true,
                        'position' => $position,
                    ],
                );
            }
        }
    }
}
