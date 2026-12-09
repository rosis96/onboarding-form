<?php

namespace Database\Factories;

use App\Models\Client;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * Bare client rows for tests. Use ClientService::create() when forms and links are needed.
 *
 * @extends Factory<Client>
 */
class ClientFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $company = fake()->company();

        return [
            'company_name' => $company,
            'website' => 'https://'.Str::slug($company).'.example',
            'industry' => fake()->randomElement(['Software', 'Consulting', 'Manufacturing', 'Healthcare']),
            'primary_contact_name' => fake()->name(),
            'primary_contact_email' => fake()->unique()->safeEmail(),
            'status' => 'not_started',
        ];
    }

    public function configure(): static
    {
        return $this->afterMaking(function (Client $client) {
            $client->reference ??= 'RC-T'.strtoupper(Str::random(6));
        });
    }
}
