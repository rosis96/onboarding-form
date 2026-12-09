"use client";

import { useQuery } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { IntegrationsSettings } from "./integrations-settings";
import { LogoUpload } from "./logo-upload";
import { ReadinessTemplates } from "./readiness-templates";
import { SettingsSection, settingsKey, type SettingField, type Settings } from "./settings-section";

const TIMEZONES: string[] = (() => {
  try {
    return (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  } catch {
    return [];
  }
})();

const BRANDING: SettingField[] = [
  { key: "branding.company_name", label: "Company name", type: "text", max: 120, description: "Shown on client forms and emails." },
  { key: "branding.contact_email", label: "Contact email", type: "email", description: "Shown to clients who need help." },
  { key: "branding.primary_color", label: "Primary colour", type: "color" },
  { key: "branding.accent_color", label: "Accent colour", type: "color" },
];
const GENERAL: SettingField[] = [
  { key: "general.default_timezone", label: "Default timezone", type: "text", list: TIMEZONES, placeholder: "UTC" },
  { key: "general.default_currency", label: "Default currency", type: "text", max: 3, placeholder: "USD", description: "Three-letter ISO code." },
];
const FORMS: SettingField[] = [
  { key: "forms.default_onboarding_template_id", label: "Default onboarding template", type: "template", kind: "onboarding" },
  { key: "forms.default_infrastructure_template_id", label: "Default infrastructure template", type: "template", kind: "infrastructure" },
  { key: "forms.max_repeatable_items", label: "Max items per repeatable group", type: "number", min: 1, max: 500 },
  { key: "senders.require_photo", label: "Require a sender photo", type: "boolean" },
  { key: "senders.require_authorization", label: "Require sender authorization before approval", type: "boolean" },
  { key: "calendar.default_meeting_duration", label: "Default meeting duration", type: "number", min: 5, max: 480, suffix: "minutes" },
  { key: "calendar.default_platform", label: "Default meeting platform", type: "text", max: 100 },
];
const REMINDERS: SettingField[] = [
  { key: "reminders.enabled", label: "Send reminders for unfinished forms", type: "boolean" },
  { key: "reminders.first_after_days", label: "First reminder after", type: "number", min: 1, max: 60, suffix: "days" },
  { key: "reminders.frequency_days", label: "Then every", type: "number", min: 1, max: 60, suffix: "days" },
  { key: "reminders.max_count", label: "Maximum reminders", type: "number", min: 0, max: 20 },
];
const NOTIFICATIONS: SettingField[] = [
  { key: "notifications.sender_name", label: "Email sender name", type: "text", max: 120 },
  { key: "notifications.reply_to", label: "Reply-to address", type: "email" },
  { key: "notifications.admin_recipients", label: "Admin notification recipients", type: "emails", description: "Comma-separated email addresses (up to 20)." },
];
const SECURITY: SettingField[] = [
  { key: "security.link_expiration_days", label: "Access links expire after", type: "number", min: 0, max: 3650, suffix: "days", description: "0 means links do not expire by default." },
  { key: "security.form_session_hours", label: "Client form session length", type: "number", min: 1, max: 168, suffix: "hours" },
  { key: "security.require_admin_2fa", label: "Require two-factor authentication for team members", type: "boolean" },
];
const FILES: SettingField[] = [
  { key: "files.max_upload_mb", label: "Maximum upload size", type: "number", min: 1, max: 25, suffix: "MB" },
  { key: "files.allow_zip", label: "Allow ZIP uploads", type: "boolean" },
  { key: "files.allowed_extensions", label: "Allowed file types", type: "multi", options: ["jpg", "jpeg", "png", "webp", "pdf", "csv", "txt", "xlsx", "docx", "pptx", "zip"] },
];
const RETENTION: SettingField[] = [
  { key: "retention.audit_log_days", label: "Keep audit logs for", type: "number", min: 30, max: 3650, suffix: "days" },
  { key: "retention.export_file_days", label: "Keep export files for", type: "number", min: 1, max: 90, suffix: "days" },
  { key: "retention.archived_client_days", label: "Purge archived clients after", type: "number", min: 0, max: 3650, suffix: "days", description: "0 keeps archived clients indefinitely." },
];

export function SettingsView() {
  const { can, user } = useAuth();
  const canSettings = can("settings.manage");
  const canIntegrations = can("integrations.manage");
  const canReadiness = can("readiness.manage");
  const settings = useQuery({
    queryKey: settingsKey,
    queryFn: async () => (await api.get<{ data: Settings }>("/settings")).data,
    enabled: canSettings,
  });

  if (!user) return <PageHeader title="Settings" />;
  if (!canSettings && !canIntegrations && !canReadiness) {
    return (
      <div>
        <PageHeader title="Settings" />
        <EmptyState icon={Lock} title="Access restricted" description="You do not have permission to manage settings." />
      </div>
    );
  }

  const first = canSettings ? "general" : canIntegrations ? "integrations" : "readiness";

  const settingsBody = (render: (s: Settings) => React.ReactNode) =>
    settings.isError ? <QueryError error={settings.error} onRetry={() => settings.refetch()} /> : !settings.data ? <SkeletonRows rows={6} /> : render(settings.data);

  return (
    <div>
      <PageHeader title="Settings" description="Workspace branding, form behaviour, integrations and readiness checklists." />
      <Tabs defaultValue={first}>
        <TabsList className="flex-wrap">
          {canSettings ? <TabsTrigger value="general">General & branding</TabsTrigger> : null}
          {canSettings ? <TabsTrigger value="forms">Forms & reminders</TabsTrigger> : null}
          {canSettings ? <TabsTrigger value="security">Security & files</TabsTrigger> : null}
          {canIntegrations ? <TabsTrigger value="integrations">Integrations</TabsTrigger> : null}
          {canReadiness ? <TabsTrigger value="readiness">Readiness</TabsTrigger> : null}
        </TabsList>

        {canSettings ? (
          <>
            <TabsContent value="general" className="space-y-4 pt-4">
              {settingsBody((s) => (
                <>
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base font-medium">Logo</CardTitle>
                      <CardDescription>Shown on the sign-in page and client forms.</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <LogoUpload logoFileId={(s["branding.logo_file_id"] as string | null) ?? null} />
                    </CardContent>
                  </Card>
                  <SettingsSection id="branding" title="Branding" fields={BRANDING} settings={s} />
                  <SettingsSection id="general" title="General" fields={GENERAL} settings={s} />
                </>
              ))}
            </TabsContent>
            <TabsContent value="forms" className="space-y-4 pt-4">
              {settingsBody((s) => (
                <>
                  <SettingsSection id="forms" title="Forms, senders and meetings" fields={FORMS} settings={s} />
                  <SettingsSection id="reminders" title="Reminders" description="Automatic emails to clients who have not finished their forms." fields={REMINDERS} settings={s} />
                  <SettingsSection id="notifications" title="Email notifications" fields={NOTIFICATIONS} settings={s} />
                </>
              ))}
            </TabsContent>
            <TabsContent value="security" className="space-y-4 pt-4">
              {settingsBody((s) => (
                <>
                  <SettingsSection id="security" title="Security" fields={SECURITY} settings={s} />
                  <SettingsSection id="files" title="File uploads" fields={FILES} settings={s} />
                  <SettingsSection id="retention" title="Data retention" fields={RETENTION} settings={s} />
                </>
              ))}
            </TabsContent>
          </>
        ) : null}
        {canIntegrations ? (
          <TabsContent value="integrations" className="pt-4">
            <IntegrationsSettings />
          </TabsContent>
        ) : null}
        {canReadiness ? (
          <TabsContent value="readiness" className="pt-4">
            <ReadinessTemplates />
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}
