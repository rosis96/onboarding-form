<?php

namespace Database\Seeders;

use App\Models\FormTemplate;
use App\Services\Forms\FormSchemaManager;
use Database\Seeders\Data\InfrastructureTemplate;
use Database\Seeders\Data\OnboardingTemplate;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

class FormTemplateSeeder extends Seeder
{
    /**
     * Create and publish the default onboarding and infrastructure templates (idempotent).
     */
    public function run(FormSchemaManager $manager): void
    {
        $templates = [
            [
                'name' => 'Default onboarding form',
                'kind' => 'onboarding',
                'description' => 'Company information, contacts, sender identities and email infrastructure.',
                'schema' => OnboardingTemplate::schema(),
            ],
            [
                'name' => 'Default campaign infrastructure form',
                'kind' => 'infrastructure',
                'description' => 'Services, ICPs, blocklists, case studies, messaging, reply handling, calendars and qualification.',
                'schema' => InfrastructureTemplate::schema(),
            ],
        ];

        foreach ($templates as $definition) {
            if (FormTemplate::where('slug', Str::slug($definition['name']))->exists()) {
                continue;
            }

            $template = $manager->createTemplate(
                $definition['name'],
                $definition['kind'],
                $definition['schema'],
                null,
                $definition['description'],
                publish: true,
            );

            FormTemplate::where('kind', $definition['kind'])->where('id', '!=', $template->id)->update(['is_default' => false]);
            $template->forceFill(['is_default' => true])->save();
        }
    }
}
