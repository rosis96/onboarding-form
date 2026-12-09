<?php

use App\Http\Controllers\Api\V1\AccessLinkController;
use App\Http\Controllers\Api\V1\ActivityController;
use App\Http\Controllers\Api\V1\Auth\AccountController;
use App\Http\Controllers\Api\V1\Auth\AuthController;
use App\Http\Controllers\Api\V1\Auth\InvitationController;
use App\Http\Controllers\Api\V1\BlocklistController;
use App\Http\Controllers\Api\V1\CalendarController;
use App\Http\Controllers\Api\V1\ClientController;
use App\Http\Controllers\Api\V1\ClientRecordController;
use App\Http\Controllers\Api\V1\DashboardController;
use App\Http\Controllers\Api\V1\ExportController;
use App\Http\Controllers\Api\V1\FileController;
use App\Http\Controllers\Api\V1\FormTemplateController;
use App\Http\Controllers\Api\V1\NotificationController;
use App\Http\Controllers\Api\V1\Public\FormSessionController;
use App\Http\Controllers\Api\V1\Public\PublicFormController;
use App\Http\Controllers\Api\V1\ReadinessController;
use App\Http\Controllers\Api\V1\SettingsController;
use App\Http\Controllers\Api\V1\SubmissionController;
use App\Http\Controllers\Api\V1\TeamController;
use App\Support\Permissions as P;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    Route::get('health', fn () => response()->json(['data' => ['status' => 'ok']]))->name('health');

    // ----- Authentication (public) -----
    Route::prefix('auth')->group(function () {
        Route::post('login', [AuthController::class, 'login'])->middleware('throttle:login');
        Route::post('two-factor', [AuthController::class, 'verifyTwoFactor'])->middleware('throttle:otp');
        Route::post('forgot-password', [AuthController::class, 'forgotPassword'])->middleware('throttle:password-reset');
        Route::post('reset-password', [AuthController::class, 'resetPassword'])->middleware('throttle:password-reset');
    });
    Route::get('invitations/{token}', [InvitationController::class, 'show'])->middleware('throttle:form-session');
    Route::post('invitations/{token}/accept', [InvitationController::class, 'accept'])->middleware('throttle:form-session');

    // ----- Signed downloads (URL signature is the authorization) -----
    Route::get('files/{file}/signed', [FileController::class, 'signed'])->middleware('signed:relative')->name('files.signed');
    Route::get('exports/files/{file}/signed', [ExportController::class, 'signed'])->middleware('signed:relative')->name('exports.signed');
    Route::get('branding/logo', [SettingsController::class, 'logo'])->name('branding.logo');

    // ----- Integrations (provider redirects and webhooks) -----
    Route::get('integrations/calendar/{provider}/callback', [CalendarController::class, 'callback'])->whereIn('provider', ['calendly', 'google', 'microsoft']);
    Route::post('webhooks/calendly', [CalendarController::class, 'calendlyWebhook'])->middleware('throttle:webhooks');

    // ----- Client-facing forms -----
    Route::prefix('public')->group(function () {
        Route::post('form-sessions', [FormSessionController::class, 'store'])->middleware('throttle:form-session');

        Route::prefix('forms/{form}')->middleware('throttle:public-forms')->group(function () {
            Route::middleware('form.session:otp')->group(function () {
                Route::post('otp/verify', [FormSessionController::class, 'verifyOtp'])->middleware('throttle:otp');
                Route::post('otp/resend', [FormSessionController::class, 'resendOtp'])->middleware('throttle:otp');
                Route::delete('session', [FormSessionController::class, 'destroy']);
            });

            Route::middleware('form.session')->group(function () {
                Route::get('/', [PublicFormController::class, 'show']);
                Route::get('progress', [PublicFormController::class, 'progress']);
                Route::patch('answers', [PublicFormController::class, 'patch']);
                Route::post('validate', [PublicFormController::class, 'validateForm']);
                Route::post('submit', [PublicFormController::class, 'submit']);
                Route::post('clarifications/{clarification}/reply', [PublicFormController::class, 'replyClarification']);

                Route::post('files', [PublicFormController::class, 'uploadFile'])->middleware('throttle:uploads');
                Route::get('files/{file}/url', [PublicFormController::class, 'fileUrl']);
                Route::delete('files/{file}', [PublicFormController::class, 'deleteFile']);
                Route::post('csv-parse', [PublicFormController::class, 'parseCsv']);

                Route::get('blocklist', [PublicFormController::class, 'blocklist']);
                Route::post('blocklist', [PublicFormController::class, 'blocklistAdd']);
                Route::post('blocklist/upload', [PublicFormController::class, 'blocklistUpload'])->middleware('throttle:uploads');
                Route::post('blocklist/preview', [PublicFormController::class, 'blocklistPreview']);
                Route::post('blocklist/confirm', [PublicFormController::class, 'blocklistConfirm']);
                Route::post('blocklist/delete', [PublicFormController::class, 'blocklistDelete']);
                Route::post('blocklist/complete', [PublicFormController::class, 'blocklistConfirmComplete']);

                Route::get('calendars', [PublicFormController::class, 'calendars']);
                Route::post('calendars', [PublicFormController::class, 'calendarCreate']);
                Route::post('calendars/{connection}/connect', [PublicFormController::class, 'calendarConnect']);
                Route::post('calendars/{connection}/token', [PublicFormController::class, 'calendarToken']);
                Route::post('calendars/{connection}/test', [PublicFormController::class, 'calendarTest']);
                Route::delete('calendars/{connection}', [PublicFormController::class, 'calendarDelete']);
            });
        });
    });

    // ----- Authenticated admin API -----
    Route::middleware(['auth:sanctum', 'active'])->group(function () {
        Route::post('auth/logout', [AuthController::class, 'logout']);
        Route::get('auth/me', [AuthController::class, 'me']);

        Route::prefix('account')->group(function () {
            Route::patch('/', [AccountController::class, 'update']);
            Route::put('password', [AccountController::class, 'changePassword']);
            Route::post('two-factor', [AccountController::class, 'beginTwoFactor']);
            Route::post('two-factor/confirm', [AccountController::class, 'confirmTwoFactor'])->middleware('throttle:otp');
            Route::delete('two-factor', [AccountController::class, 'disableTwoFactor']);
            Route::post('two-factor/recovery-codes', [AccountController::class, 'regenerateRecoveryCodes']);
            Route::get('notification-preferences', [AccountController::class, 'notificationPreferences']);
            Route::put('notification-preferences', [AccountController::class, 'updateNotificationPreferences']);
        });

        Route::get('notifications', [NotificationController::class, 'index']);
        Route::post('notifications/read-all', [NotificationController::class, 'markAllRead']);
        Route::post('notifications/{notification}/read', [NotificationController::class, 'markRead']);

        Route::get('dashboard', DashboardController::class);

        // Cross-client module views (scoped to visible clients and permitted areas)
        Route::get('records/{entity}', [ClientRecordController::class, 'global']);
        Route::get('files', [FileController::class, 'global']);
        Route::get('calendars', [CalendarController::class, 'global']);

        // Team & roles
        Route::get('team/directory', [TeamController::class, 'directory']);
        Route::middleware('permission:'.P::TEAM_MANAGE)->group(function () {
            Route::get('team', [TeamController::class, 'index']);
            Route::post('team/invitations', [TeamController::class, 'invite']);
            Route::get('team/invitations', [TeamController::class, 'invitations']);
            Route::delete('team/invitations/{invitation}', [TeamController::class, 'revokeInvitation']);
            Route::patch('team/{user}', [TeamController::class, 'update']);
        });
        Route::middleware('permission:'.P::TEAM_MANAGE.'|'.P::ROLES_MANAGE)->group(function () {
            Route::get('roles', [TeamController::class, 'roles']);
            Route::get('permissions', [TeamController::class, 'permissions']);
        });
        Route::middleware('permission:'.P::ROLES_MANAGE)->group(function () {
            Route::post('roles', [TeamController::class, 'storeRole']);
            Route::patch('roles/{role}', [TeamController::class, 'updateRole']);
        });

        // Clients
        Route::get('clients', [ClientController::class, 'index']);
        Route::post('clients', [ClientController::class, 'store'])->middleware('permission:'.P::CLIENTS_CREATE);
        Route::post('clients/bulk-archive', [ClientController::class, 'bulkArchive'])->middleware('permission:'.P::CLIENTS_ARCHIVE);
        Route::post('clients/{client}/restore', [ClientController::class, 'restore'])->middleware('permission:'.P::CLIENTS_ARCHIVE);

        Route::prefix('clients/{client}')->group(function () {
            Route::get('/', [ClientController::class, 'show'])->name('clients.show')->withTrashed();
            Route::patch('/', [ClientController::class, 'update']);
            Route::delete('/', [ClientController::class, 'destroy']);
            Route::put('assignments', [ClientController::class, 'assign']);
            Route::get('overview', [ClientController::class, 'overview'])->withTrashed();
            Route::get('status-history', [ClientController::class, 'statusHistory'])->withTrashed();
            Route::get('activity', [ActivityController::class, 'client'])->withTrashed();

            Route::get('links', [AccessLinkController::class, 'index']);
            Route::middleware('permission:'.P::LINKS_MANAGE)->group(function () {
                Route::post('links', [AccessLinkController::class, 'store']);
                Route::post('links/{link}/regenerate', [AccessLinkController::class, 'regenerate']);
                Route::post('links/{link}/revoke', [AccessLinkController::class, 'revoke']);
                Route::patch('links/{link}', [AccessLinkController::class, 'update']);
                Route::post('links/{link}/reveal', [AccessLinkController::class, 'reveal']);
                Route::post('links/{link}/send', [AccessLinkController::class, 'send']);
            });

            // Forms, submissions & reviews
            Route::get('forms/{kind}', [SubmissionController::class, 'show'])->whereIn('kind', ['onboarding', 'infrastructure']);
            Route::get('forms/{kind}/revisions/{revision}', [SubmissionController::class, 'revision'])->whereIn('kind', ['onboarding', 'infrastructure']);
            Route::get('forms/{kind}/compare', [SubmissionController::class, 'compare'])->whereIn('kind', ['onboarding', 'infrastructure']);
            Route::get('clarifications', [SubmissionController::class, 'clarifications']);
            Route::middleware('permission:'.P::TEMPLATES_MANAGE)->group(function () {
                Route::post('forms/{kind}/override', [FormTemplateController::class, 'createOverride'])->whereIn('kind', ['onboarding', 'infrastructure']);
                Route::put('form-versions/{version}', [FormTemplateController::class, 'saveOverride']);
                Route::post('form-versions/{version}/publish', [FormTemplateController::class, 'publishOverride']);
                Route::get('forms/{kind}/migration-preview', [FormTemplateController::class, 'migrationPreview'])->whereIn('kind', ['onboarding', 'infrastructure']);
                Route::post('forms/{kind}/migrate', [FormTemplateController::class, 'migrate'])->whereIn('kind', ['onboarding', 'infrastructure']);
            });

            // Generic structured records
            Route::get('records/{entity}', [ClientRecordController::class, 'index']);
            Route::post('records/{entity}', [ClientRecordController::class, 'store']);
            Route::put('records/{entity}', [ClientRecordController::class, 'update']);
            Route::post('records/{entity}/reorder', [ClientRecordController::class, 'reorder']);
            Route::get('records/{entity}/{record}', [ClientRecordController::class, 'show']);
            Route::patch('records/{entity}/{record}', [ClientRecordController::class, 'update']);
            Route::delete('records/{entity}/{record}', [ClientRecordController::class, 'destroy']);
            Route::post('records/{entity}/{record}/restore', [ClientRecordController::class, 'restore']);
            Route::post('senders/{sender}/authorizations', [ClientRecordController::class, 'authorizeSender']);

            // Blocklist
            Route::get('blocklist', [BlocklistController::class, 'index']);
            Route::get('blocklist/stats', [BlocklistController::class, 'stats']);
            Route::post('blocklist', [BlocklistController::class, 'store']);
            Route::patch('blocklist/{entry}', [BlocklistController::class, 'update']);
            Route::post('blocklist/delete', [BlocklistController::class, 'bulkDelete']);
            Route::get('blocklist/export', [BlocklistController::class, 'export']);
            Route::get('blocklist/imports', [BlocklistController::class, 'imports']);
            Route::post('blocklist/imports/upload', [BlocklistController::class, 'importUpload'])->middleware('throttle:uploads');
            Route::post('blocklist/imports/preview', [BlocklistController::class, 'importPreview']);
            Route::post('blocklist/imports/confirm', [BlocklistController::class, 'importConfirm']);
            Route::get('blocklist/imports/{import}/rows', [BlocklistController::class, 'importRows']);
            Route::get('blocklist/imports/{import}/invalid', [BlocklistController::class, 'exportInvalid']);
            Route::post('blocklist/check', [BlocklistController::class, 'check'])->middleware('throttle:uploads');
            Route::get('blocklist/check/{job}', [BlocklistController::class, 'checkStatus']);

            // Files
            Route::get('files', [FileController::class, 'index']);
            Route::post('files', [FileController::class, 'store'])->middleware('throttle:uploads');
            Route::patch('files/{file}', [FileController::class, 'update']);
            Route::post('files/{file}/replace', [FileController::class, 'replace'])->middleware('throttle:uploads');
            Route::post('files/{file}/archive', [FileController::class, 'archive']);
            Route::post('files/{file}/restore', [FileController::class, 'restore']);
            Route::delete('files/{file}', [FileController::class, 'destroy']);
            Route::get('files/{file}/url', [FileController::class, 'downloadUrl']);

            // Calendars
            Route::get('calendars', [CalendarController::class, 'index']);
            Route::post('calendars', [CalendarController::class, 'store']);
            Route::patch('calendars/{connection}', [CalendarController::class, 'update']);
            Route::delete('calendars/{connection}', [CalendarController::class, 'destroy']);
            Route::post('calendars/{connection}/connect', [CalendarController::class, 'connect']);
            Route::post('calendars/{connection}/token', [CalendarController::class, 'token']);
            Route::post('calendars/{connection}/test', [CalendarController::class, 'test']);
            Route::post('calendars/{connection}/sync', [CalendarController::class, 'sync']);
            Route::post('calendars/{connection}/disconnect', [CalendarController::class, 'disconnect']);
            Route::put('calendars/{connection}/event-types', [CalendarController::class, 'selectEventTypes']);

            // Readiness & exports
            Route::get('readiness', [ReadinessController::class, 'show']);
            Route::patch('readiness/{item}', [ReadinessController::class, 'update']);
            Route::post('exports', [ExportController::class, 'store']);
        });

        // Submission review actions
        Route::get('submissions', [SubmissionController::class, 'index']);
        Route::post('submissions/{submission}/reviews', [SubmissionController::class, 'review']);
        Route::post('submissions/{submission}/approve', [SubmissionController::class, 'approve']);
        Route::post('submissions/{submission}/reopen', [SubmissionController::class, 'reopen']);
        Route::post('submissions/{submission}/clarifications', [SubmissionController::class, 'requestClarifications']);
        Route::post('clarifications/{clarification}/resolve', [SubmissionController::class, 'resolve']);
        Route::post('clarifications/{clarification}/cancel', [SubmissionController::class, 'cancel']);
        Route::post('clarifications/{clarification}/comments', [SubmissionController::class, 'comment']);

        // Form templates
        Route::get('form-templates', [FormTemplateController::class, 'index']);
        Route::get('form-templates/meta', [FormTemplateController::class, 'meta']);
        Route::get('form-templates/{template}', [FormTemplateController::class, 'show']);
        Route::get('form-templates/{template}/versions', [FormTemplateController::class, 'versions']);
        Route::get('form-templates/{template}/versions/{version}', [FormTemplateController::class, 'version']);
        Route::middleware('permission:'.P::TEMPLATES_MANAGE)->group(function () {
            Route::post('form-templates', [FormTemplateController::class, 'store']);
            Route::patch('form-templates/{template}', [FormTemplateController::class, 'update']);
            Route::put('form-templates/{template}/draft', [FormTemplateController::class, 'saveDraft']);
            Route::delete('form-templates/{template}/draft', [FormTemplateController::class, 'discardDraft']);
            Route::post('form-templates/{template}/publish', [FormTemplateController::class, 'publish']);
            Route::post('form-templates/{template}/duplicate', [FormTemplateController::class, 'duplicate']);
            Route::post('form-templates/{template}/preview', [FormTemplateController::class, 'preview']);
        });

        // Exports
        Route::get('exports/options', [ExportController::class, 'options']);
        Route::get('exports', [ExportController::class, 'index']);
        Route::get('exports/{export}', [ExportController::class, 'show']);
        Route::delete('exports/{export}', [ExportController::class, 'destroy']);
        Route::get('exports/{export}/files/{file}/url', [ExportController::class, 'downloadUrl']);

        // Global suppression
        Route::middleware('permission:'.P::SUPPRESSION_MANAGE)->group(function () {
            Route::get('suppression', [BlocklistController::class, 'globalIndex']);
            Route::post('suppression', [BlocklistController::class, 'globalStore']);
            Route::delete('suppression/{entry}', [BlocklistController::class, 'globalDestroy']);
        });

        // Activity / audit
        Route::middleware('permission:'.P::AUDIT_VIEW)->group(function () {
            Route::get('activity', [ActivityController::class, 'index']);
            Route::get('activity/export', [ActivityController::class, 'export']);
        });

        // Readiness templates & settings
        Route::middleware('permission:'.P::READINESS_MANAGE)->group(function () {
            Route::get('readiness-templates', [ReadinessController::class, 'templates']);
            Route::patch('readiness-templates/{template}/items/{item}', [ReadinessController::class, 'updateTemplateItem']);
        });
        Route::middleware('permission:'.P::SETTINGS_MANAGE)->group(function () {
            Route::get('settings', [SettingsController::class, 'index']);
            Route::put('settings', [SettingsController::class, 'update']);
            Route::post('settings/logo', [SettingsController::class, 'uploadLogo'])->middleware('throttle:uploads');
        });
        Route::middleware('permission:'.P::INTEGRATIONS_MANAGE)->group(function () {
            Route::get('integrations', [SettingsController::class, 'integrations']);
            Route::put('integrations/{provider}', [SettingsController::class, 'updateIntegration']);
        });
    });
});
