<?php

namespace App\Support;

/**
 * Central catalogue of permission keys and the default permissions of each system role.
 */
final class Permissions
{
    public const CLIENTS_VIEW = 'clients.view';

    public const CLIENTS_VIEW_ALL = 'clients.view_all';

    public const CLIENTS_CREATE = 'clients.create';

    public const CLIENTS_UPDATE = 'clients.update';

    public const CLIENTS_ARCHIVE = 'clients.archive';

    public const LINKS_MANAGE = 'clients.links.manage';

    public const TEAM_MANAGE = 'team.manage';

    public const ROLES_MANAGE = 'roles.manage';

    public const SETTINGS_MANAGE = 'settings.manage';

    public const TEMPLATES_MANAGE = 'templates.manage';

    public const INTEGRATIONS_MANAGE = 'integrations.manage';

    public const AUDIT_VIEW = 'audit.view';

    public const EXPORTS_CREATE = 'exports.create';

    public const EXPORTS_MANAGE = 'exports.manage';

    public const SUBMISSIONS_VIEW = 'submissions.view';

    public const SUBMISSIONS_REVIEW = 'submissions.review';

    public const SUBMISSIONS_APPROVE = 'submissions.approve';

    public const NOTES_VIEW = 'notes.view';

    public const NOTES_MANAGE = 'notes.manage';

    public const SUPPRESSION_MANAGE = 'suppression.manage';

    public const READINESS_MANAGE = 'readiness.manage';

    /**
     * Data areas of a client workspace. Each area has a ".view" and ".manage" permission.
     *
     * @var array<string, string>
     */
    public const AREAS = [
        'company' => 'Company information',
        'contacts' => 'Contacts',
        'senders' => 'Sender profiles',
        'infrastructure' => 'Email infrastructure & domains',
        'services' => 'Services & offers',
        'icp' => 'ICP profiles',
        'blocklists' => 'Blocklists',
        'case_studies' => 'Case studies',
        'messaging' => 'Value propositions & messaging',
        'reply_handling' => 'Reply handling & FAQs',
        'calendars' => 'Calendars & booking',
        'qualification' => 'Qualification rules',
        'files' => 'Files',
    ];

    /**
     * @return array<string, array{name: string, group: string}>
     */
    public static function definitions(): array
    {
        $definitions = [
            self::CLIENTS_VIEW => ['name' => 'View assigned clients', 'group' => 'clients'],
            self::CLIENTS_VIEW_ALL => ['name' => 'View all clients', 'group' => 'clients'],
            self::CLIENTS_CREATE => ['name' => 'Create clients', 'group' => 'clients'],
            self::CLIENTS_UPDATE => ['name' => 'Update clients', 'group' => 'clients'],
            self::CLIENTS_ARCHIVE => ['name' => 'Archive and restore clients', 'group' => 'clients'],
            self::LINKS_MANAGE => ['name' => 'Manage secure client form links', 'group' => 'clients'],
            self::TEAM_MANAGE => ['name' => 'Manage team members', 'group' => 'administration'],
            self::ROLES_MANAGE => ['name' => 'Manage roles and permissions', 'group' => 'administration'],
            self::SETTINGS_MANAGE => ['name' => 'Manage global settings', 'group' => 'administration'],
            self::TEMPLATES_MANAGE => ['name' => 'Manage form templates', 'group' => 'administration'],
            self::INTEGRATIONS_MANAGE => ['name' => 'Manage integrations', 'group' => 'administration'],
            self::AUDIT_VIEW => ['name' => 'View audit logs', 'group' => 'administration'],
            self::EXPORTS_CREATE => ['name' => 'Create exports', 'group' => 'exports'],
            self::EXPORTS_MANAGE => ['name' => 'Manage all exports', 'group' => 'exports'],
            self::SUBMISSIONS_VIEW => ['name' => 'View submissions', 'group' => 'review'],
            self::SUBMISSIONS_REVIEW => ['name' => 'Review submissions and request clarifications', 'group' => 'review'],
            self::SUBMISSIONS_APPROVE => ['name' => 'Approve submissions', 'group' => 'review'],
            self::NOTES_VIEW => ['name' => 'View internal notes', 'group' => 'collaboration'],
            self::NOTES_MANAGE => ['name' => 'Manage internal notes', 'group' => 'collaboration'],
            self::SUPPRESSION_MANAGE => ['name' => 'Manage opt-out and global suppression rules', 'group' => 'blocklists'],
            self::READINESS_MANAGE => ['name' => 'Manage campaign readiness', 'group' => 'review'],
        ];

        foreach (self::AREAS as $area => $label) {
            $definitions["{$area}.view"] = ['name' => "View {$label}", 'group' => $area];
            $definitions["{$area}.manage"] = ['name' => "Manage {$label}", 'group' => $area];
        }

        return $definitions;
    }

    /**
     * @return array<int, string>
     */
    public static function all(): array
    {
        return array_keys(self::definitions());
    }

    /**
     * @param  array<int, string>  $areas
     * @return array<int, string>
     */
    private static function areas(array $areas, bool $manage): array
    {
        $keys = [];
        foreach ($areas as $area) {
            $keys[] = "{$area}.view";
            if ($manage) {
                $keys[] = "{$area}.manage";
            }
        }

        return $keys;
    }

    /**
     * Default system roles.
     *
     * @return array<string, array{name: string, description: string, department: string|null, permissions: array<int, string>}>
     */
    public static function roles(): array
    {
        $allAreas = array_keys(self::AREAS);

        return [
            'super_admin' => [
                'name' => 'Super Admin',
                'description' => 'Full system access.',
                'department' => null,
                'permissions' => self::all(),
            ],
            'account_manager' => [
                'name' => 'Account Manager',
                'description' => 'Manages assigned clients, reviews submissions and requests clarifications.',
                'department' => 'account_management',
                'permissions' => [
                    self::CLIENTS_VIEW, self::CLIENTS_CREATE, self::CLIENTS_UPDATE, self::LINKS_MANAGE,
                    self::SUBMISSIONS_VIEW, self::SUBMISSIONS_REVIEW, self::SUBMISSIONS_APPROVE,
                    self::NOTES_VIEW, self::NOTES_MANAGE, self::EXPORTS_CREATE, self::READINESS_MANAGE,
                    ...self::areas($allAreas, true),
                ],
            ],
            'infrastructure' => [
                'name' => 'Infrastructure Team',
                'description' => 'Sender profiles, domains and email infrastructure readiness.',
                'department' => 'infrastructure',
                'permissions' => [
                    self::CLIENTS_VIEW, self::CLIENTS_VIEW_ALL, self::NOTES_VIEW, self::NOTES_MANAGE, self::EXPORTS_CREATE,
                    'company.view', 'contacts.view', 'files.view',
                    ...self::areas(['senders', 'infrastructure'], true),
                ],
            ],
            'lead_research' => [
                'name' => 'Lead Research Team',
                'description' => 'ICPs, blocklists, target industries and qualification criteria.',
                'department' => 'lead_research',
                'permissions' => [
                    self::CLIENTS_VIEW, self::CLIENTS_VIEW_ALL, self::NOTES_VIEW, self::NOTES_MANAGE, self::EXPORTS_CREATE,
                    'company.view', 'services.view', 'files.view',
                    ...self::areas(['icp', 'blocklists', 'qualification'], true),
                ],
            ],
            'copywriting' => [
                'name' => 'Copywriting Team',
                'description' => 'Services, case studies, value propositions and messaging.',
                'department' => 'copywriting',
                'permissions' => [
                    self::CLIENTS_VIEW, self::CLIENTS_VIEW_ALL, self::NOTES_VIEW, self::NOTES_MANAGE, self::EXPORTS_CREATE,
                    'company.view', 'icp.view', 'senders.view', 'files.view',
                    ...self::areas(['services', 'case_studies', 'messaging'], true),
                ],
            ],
            'reply_handling' => [
                'name' => 'Reply Handling Team',
                'description' => 'FAQs, objection handling, playbooks, booking rules and approved messaging.',
                'department' => 'reply_handling',
                'permissions' => [
                    self::CLIENTS_VIEW, self::CLIENTS_VIEW_ALL, self::NOTES_VIEW, self::NOTES_MANAGE, self::EXPORTS_CREATE,
                    'company.view', 'contacts.view', 'services.view', 'icp.view', 'case_studies.view', 'messaging.view',
                    'qualification.view', 'files.view',
                    ...self::areas(['reply_handling', 'calendars'], true),
                ],
            ],
            'read_only' => [
                'name' => 'Read-only User',
                'description' => 'Views authorized client information without editing.',
                'department' => null,
                'permissions' => [
                    self::CLIENTS_VIEW, self::SUBMISSIONS_VIEW, self::NOTES_VIEW,
                    ...self::areas($allAreas, false),
                ],
            ],
        ];
    }
}
