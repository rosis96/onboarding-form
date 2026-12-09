<?php

namespace Tests\Feature;

use App\Models\User;
use Tests\TestCase;

class AuthTest extends TestCase
{
    public function test_admin_can_log_in_with_valid_credentials(): void
    {
        $user = User::factory()->withRole('account_manager')->create(['email' => 'am@revcadence.test']);

        $this->postJson('/api/v1/auth/login', ['email' => 'am@revcadence.test', 'password' => 'Password-1234'])
            ->assertOk()
            ->assertJsonPath('data.user.email', 'am@revcadence.test');

        $this->assertAuthenticatedAs($user);
    }

    public function test_login_fails_with_wrong_password_without_revealing_account_existence(): void
    {
        User::factory()->create(['email' => 'someone@revcadence.test']);

        $wrongPassword = $this->postJson('/api/v1/auth/login', ['email' => 'someone@revcadence.test', 'password' => 'nope-nope-nope']);
        $unknownUser = $this->postJson('/api/v1/auth/login', ['email' => 'missing@revcadence.test', 'password' => 'nope-nope-nope']);

        $wrongPassword->assertStatus(422);
        $unknownUser->assertStatus(422);
        $this->assertSame($wrongPassword->json('message'), $unknownUser->json('message'));
        $this->assertGuest();
    }

    public function test_inactive_users_cannot_log_in(): void
    {
        User::factory()->inactive()->create(['email' => 'off@revcadence.test']);

        $this->postJson('/api/v1/auth/login', ['email' => 'off@revcadence.test', 'password' => 'Password-1234'])->assertStatus(422);
        $this->assertGuest();
    }

    public function test_protected_endpoints_require_authentication(): void
    {
        $this->getJson('/api/v1/auth/me')->assertUnauthorized()->assertJsonPath('code', 'unauthenticated');
        $this->getJson('/api/v1/clients')->assertUnauthorized();
    }

    public function test_forgot_password_responds_identically_for_unknown_emails(): void
    {
        User::factory()->create(['email' => 'known@revcadence.test']);

        $known = $this->postJson('/api/v1/auth/forgot-password', ['email' => 'known@revcadence.test'])->assertOk();
        $unknown = $this->postJson('/api/v1/auth/forgot-password', ['email' => 'unknown@revcadence.test'])->assertOk();

        $this->assertSame($known->json(), $unknown->json());
    }
}
