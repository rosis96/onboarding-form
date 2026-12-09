"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCircle2, CircleDashed, Copy } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { api, ApiError, errorMessage } from "@/lib/api";

type Integration = {
  key: string;
  label: string;
  oauth: boolean;
  personal_token: boolean;
  configured: boolean;
  enabled: boolean;
  environment: "test" | "production";
  client_id: string | null;
  tenant: string | null;
  has_client_secret: boolean;
  has_webhook_key: boolean;
  configured_via_env: boolean;
  redirect_uri: string | null;
  webhook_url: string | null;
};

const key = ["integrations"];
const EDITABLE = ["calendly", "google", "microsoft"];

export function IntegrationsSettings() {
  const query = useQuery({ queryKey: key, queryFn: async () => (await api.get<{ data: Integration[] }>("/integrations")).data });
  if (query.isError) return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  if (!query.data) return <SkeletonRows rows={4} />;
  return (
    <div className="space-y-4">
      {query.data.map((i) =>
        EDITABLE.includes(i.key) ? (
          <IntegrationCard key={`${i.key}-${i.client_id}-${i.has_client_secret}-${i.has_webhook_key}`} integration={i} />
        ) : (
          <Card key={i.key}>
            <CardHeader>
              <CardTitle className="text-sm font-medium">{i.label}</CardTitle>
              <CardDescription>Always available. Clients enter booking details manually; no credentials are involved.</CardDescription>
            </CardHeader>
          </Card>
        ),
      )}
    </div>
  );
}

function IntegrationCard({ integration: i }: { integration: Integration }) {
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(i.enabled);
  const [environment, setEnvironment] = useState(i.environment);
  const [clientId, setClientId] = useState(i.client_id ?? "");
  const [tenant, setTenant] = useState(i.tenant ?? "");
  // Secrets are write-only: inputs start empty and are only sent when filled in.
  const [secret, setSecret] = useState("");
  const [webhookKey, setWebhookKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const id = (s: string) => `int-${i.key}-${s}`;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    const body: Record<string, unknown> = { is_enabled: enabled, environment, client_id: clientId.trim() || null };
    if (i.key === "microsoft") body.tenant = tenant.trim() || null;
    if (secret.trim()) body.client_secret = secret.trim();
    if (webhookKey.trim()) body.webhook_signing_key = webhookKey.trim();
    try {
      const res = await api.put<{ data: Integration[] }>(`/integrations/${i.key}`, body);
      queryClient.setQueryData(key, res.data);
      setSecret("");
      setWebhookKey("");
      toast.success(`${i.label} settings saved.`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.errors).length) setErrors(Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v[0] ?? ""])));
      else toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <form onSubmit={save} noValidate>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <CardTitle className="text-sm font-medium">{i.label}</CardTitle>
            <CardDescription>
              {i.key === "calendly" ? "OAuth app or personal access tokens entered by clients." : "OAuth app used when clients connect their calendar."}
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {i.configured ? (
              <Badge variant="outline" className="border-success/30 bg-success/10 font-normal text-success">
                <CheckCircle2 aria-hidden /> Configured
              </Badge>
            ) : (
              <Badge variant="outline" className="font-normal text-muted-foreground">
                <CircleDashed aria-hidden /> Not configured
              </Badge>
            )}
            {i.configured_via_env ? (
              <Badge variant="secondary" className="font-normal">
                Set via environment
              </Badge>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          <FieldGroup className="grid gap-5 sm:grid-cols-2">
            <Field orientation="horizontal" className="sm:col-span-2">
              <Switch id={id("enabled")} checked={enabled} onCheckedChange={setEnabled} />
              <FieldLabel htmlFor={id("enabled")} className="font-normal">
                Enabled for clients
              </FieldLabel>
            </Field>
            <Field>
              <FieldLabel htmlFor={id("env")}>Environment</FieldLabel>
              <Select value={environment} onValueChange={(v) => setEnvironment(v as Integration["environment"])}>
                <SelectTrigger id={id("env")} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="production">Production</SelectItem>
                  <SelectItem value="test">Test</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field data-invalid={!!errors.client_id}>
              <FieldLabel htmlFor={id("client")}>Client ID</FieldLabel>
              <Input id={id("client")} value={clientId} autoComplete="off" aria-invalid={!!errors.client_id} onChange={(e) => setClientId(e.target.value)} />
              {errors.client_id ? <p className="text-sm text-destructive">{errors.client_id}</p> : null}
            </Field>
            <Field data-invalid={!!errors.client_secret}>
              <FieldLabel htmlFor={id("secret")}>Client secret</FieldLabel>
              <Input
                id={id("secret")}
                type="password"
                autoComplete="new-password"
                value={secret}
                placeholder={i.has_client_secret ? "•••••••• (configured)" : "Not set"}
                aria-describedby={id("secret-desc")}
                onChange={(e) => setSecret(e.target.value)}
              />
              <FieldDescription id={id("secret-desc")}>
                {i.has_client_secret ? "A secret is stored (encrypted). Leave empty to keep it; enter a new value to replace it." : "Stored encrypted and never shown again."}
              </FieldDescription>
              {errors.client_secret ? <p className="text-sm text-destructive">{errors.client_secret}</p> : null}
            </Field>
            {i.key === "microsoft" ? (
              <Field data-invalid={!!errors.tenant}>
                <FieldLabel htmlFor={id("tenant")}>Tenant</FieldLabel>
                <Input id={id("tenant")} value={tenant} placeholder="common" aria-invalid={!!errors.tenant} onChange={(e) => setTenant(e.target.value)} />
                {errors.tenant ? <p className="text-sm text-destructive">{errors.tenant}</p> : null}
              </Field>
            ) : null}
            {i.key === "calendly" ? (
              <Field>
                <FieldLabel htmlFor={id("webhook-key")}>Webhook signing key</FieldLabel>
                <Input
                  id={id("webhook-key")}
                  type="password"
                  autoComplete="new-password"
                  value={webhookKey}
                  placeholder={i.has_webhook_key ? "•••••••• (configured)" : "Not set"}
                  onChange={(e) => setWebhookKey(e.target.value)}
                />
                <FieldDescription>Write-only. Leave empty to keep the current key.</FieldDescription>
              </Field>
            ) : null}
            {i.redirect_uri ? <ReadOnlyCopy id={id("redirect")} label="OAuth redirect URI" value={i.redirect_uri} /> : null}
            {i.webhook_url ? <ReadOnlyCopy id={id("webhook")} label="Calendly webhook URL" value={i.webhook_url} /> : null}
          </FieldGroup>
        </CardContent>
        <CardFooter className="mt-4 justify-end">
          <Button type="submit" disabled={saving}>
            {saving ? <Spinner /> : null}
            Save {i.label}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

function ReadOnlyCopy({ id, label, value }: { id: string; label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Field className="sm:col-span-2">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex gap-2">
        <Input id={id} readOnly value={value} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <Button
          type="button"
          variant="outline"
          aria-label={`Copy ${label}`}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              toast.error("Could not copy. Select the text and copy it manually.");
            }
          }}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </Field>
  );
}
