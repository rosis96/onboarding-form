"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarIcon, CheckCircle2Icon, KeyRoundIcon, LinkIcon, PlugIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { StatusBadge } from "@/components/app/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { ApiError, api, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { CalendarConnection, CalendarProvider } from "@/lib/forms/public-types";
import { useFormRuntime } from "../runtime";
import type { FieldProps } from "./types";

type CalendarsResponse = { data: CalendarConnection[]; meta: { providers: CalendarProvider[] } };

const RESULT_TEXT: Record<string, { title: string; body: string; ok: boolean }> = {
  connected: { title: "Calendar connected", body: "Your calendar account was connected successfully.", ok: true },
  denied: { title: "Connection cancelled", body: "Access was not granted, so nothing was connected. You can try again at any time.", ok: false },
  failed: { title: "Connection failed", body: "The provider did not complete the connection. Please try again, or contact your account manager.", ok: false },
  expired: { title: "Connection timed out", body: "The authorization took too long and expired. Please start the connection again.", ok: false },
};

/**
 * Client-facing calendar connections. Credentials never reach the browser: OAuth happens on the provider's
 * site, and personal access tokens are sent once to the API and never shown again.
 */
export function IntegrationField(p: FieldProps) {
  const { adapter, calendarResult } = useFormRuntime();
  const formId = adapter.formId!;
  const qc = useQueryClient();
  const key = ["public-form", formId, "calendars"];
  const query = useQuery({ queryKey: key, queryFn: () => api.get<CalendarsResponse>(`/public/forms/${formId}/calendars`) });
  const allowed = (p.field.settings?.providers as string[] | undefined) ?? null;
  const providers = (query.data?.meta.providers ?? []).filter((pr) => !allowed || allowed.includes(pr.key));
  const connections = query.data?.data ?? [];
  const [tokenFor, setTokenFor] = useState<CalendarProvider | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [connecting, setConnecting] = useState<string | null>(null);
  const result = calendarResult ? RESULT_TEXT[calendarResult] : null;
  const invalidate = () => qc.invalidateQueries({ queryKey: key });

  const startOAuth = async (provider: CalendarProvider, existing?: CalendarConnection) => {
    setConnecting(provider.key);
    try {
      await adapter.flush?.().catch(() => undefined);
      const connection = existing ?? (await api.post<{ data: CalendarConnection }>(`/public/forms/${formId}/calendars`, { provider: provider.key })).data;
      const res = await api.post<{ data: { authorization_url: string } }>(`/public/forms/${formId}/calendars/${connection.id}/connect`);
      window.location.assign(res.data.authorization_url);
    } catch (e) {
      toast.error(errorMessage(e));
      setConnecting(null);
      void invalidate();
    }
  };

  const test = useMutation({
    mutationFn: (c: CalendarConnection) =>
      api.post<{ data: CalendarConnection; result: { ok: boolean; message: string } }>(`/public/forms/${formId}/calendars/${c.id}/test`),
    onSuccess: (res) => {
      if (res.result.ok) toast.success(res.result.message || "Connection works");
      else toast.error(res.result.message || "The connection test failed");
      void invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const remove = async (c: CalendarConnection) => {
    try {
      await api.delete(`/public/forms/${formId}/calendars/${c.id}`);
      toast.success("Calendar removed");
      await invalidate();
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
  };

  return (
    <div className="space-y-4" id={p.id} tabIndex={-1}>
      {result ? (
        <Alert variant={result.ok ? "default" : "destructive"}>
          {result.ok ? <CheckCircle2Icon className="text-success" aria-hidden /> : null}
          <AlertTitle>{result.title}</AlertTitle>
          <AlertDescription>{result.body}</AlertDescription>
        </Alert>
      ) : null}

      {query.isPending ? (
        <SkeletonRows rows={3} />
      ) : query.error ? (
        <QueryError error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <>
          <div>
            <h4 className="mb-2 text-sm font-medium">Connected calendars</h4>
            {connections.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No calendars connected yet.</p>
            ) : (
              <ul className="space-y-2">
                {connections.map((c) => {
                  const provider = providers.find((pr) => pr.key === c.provider) ?? query.data?.meta.providers.find((pr) => pr.key === c.provider);
                  const needsAuth = c.status !== "connected" && provider?.oauth && c.provider !== "manual";
                  return (
                    <li key={c.id} className="space-y-2 rounded-lg border p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <CalendarIcon className="size-4 text-muted-foreground" aria-hidden />
                        <span className="text-sm font-medium">{c.display_name || c.provider_label}</span>
                        <span className="text-xs text-muted-foreground">{c.provider_label}</span>
                        <StatusBadge status={c.status} />
                      </div>
                      <dl className="grid gap-x-4 gap-y-1 text-xs text-muted-foreground sm:grid-cols-2">
                        {c.account_email ? (
                          <div>
                            <dt className="inline">Account: </dt>
                            <dd className="inline">{c.account_email}</dd>
                          </div>
                        ) : null}
                        {c.booking_url ? (
                          <div className="truncate">
                            <dt className="inline">Booking link: </dt>
                            <dd className="inline">
                              <a href={c.booking_url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                                {c.booking_url}
                              </a>
                            </dd>
                          </div>
                        ) : null}
                        {c.last_tested_at ? (
                          <div>
                            <dt className="inline">Last tested: </dt>
                            <dd className="inline">{formatDateTime(c.last_tested_at)}</dd>
                          </div>
                        ) : null}
                        {c.credential_hint ? (
                          <div>
                            <dt className="inline">Token: </dt>
                            <dd className="inline">{c.credential_hint}</dd>
                          </div>
                        ) : null}
                      </dl>
                      {c.last_error ? <p className="text-xs text-destructive">Last error: {c.last_error}</p> : null}
                      <div className="flex flex-wrap gap-2">
                        {needsAuth && provider && !p.disabled ? (
                          <Button type="button" size="sm" onClick={() => startOAuth(provider, c)} disabled={connecting !== null}>
                            {connecting === provider.key ? <Spinner /> : <PlugIcon aria-hidden />}
                            Continue connecting
                          </Button>
                        ) : null}
                        {c.provider !== "manual" ? (
                          <Button type="button" size="sm" variant="outline" onClick={() => test.mutate(c)} disabled={test.isPending}>
                            {test.isPending && test.variables?.id === c.id ? <Spinner /> : null}
                            Test connection
                          </Button>
                        ) : null}
                        {c.can_remove && !p.disabled ? (
                          <ConfirmDialog
                            title="Remove this calendar?"
                            description="We will disconnect it and stop using it for bookings."
                            destructive
                            confirmLabel="Remove"
                            onConfirm={() => remove(c)}
                            trigger={
                              <Button type="button" size="sm" variant="ghost">
                                <Trash2Icon aria-hidden />
                                Remove
                              </Button>
                            }
                          />
                        ) : c.can_remove === false ? (
                          <span className="self-center text-xs text-muted-foreground">Added by our team. Ask your account manager to remove it.</span>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {!p.disabled ? (
            <div>
              <h4 className="mb-2 text-sm font-medium">Add a calendar</h4>
              <ul className="grid gap-2 sm:grid-cols-2">
                {providers.map((pr) => {
                  const manual = pr.key === "manual";
                  const available = pr.enabled && (manual || pr.oauth || pr.personal_token);
                  return (
                    <li key={pr.key} className="flex flex-col gap-2 rounded-lg border p-3">
                      <span className="text-sm font-medium">{manual ? "Booking link" : pr.label}</span>
                      {!available ? (
                        <p className="text-xs text-muted-foreground">Not yet available — your account manager will help.</p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {manual ? (
                            <Button type="button" size="sm" variant="outline" onClick={() => setManualOpen(true)}>
                              <LinkIcon aria-hidden />
                              Add booking link
                            </Button>
                          ) : null}
                          {pr.oauth ? (
                            <Button type="button" size="sm" onClick={() => startOAuth(pr)} disabled={connecting !== null}>
                              {connecting === pr.key ? <Spinner /> : <PlugIcon aria-hidden />}
                              Connect {pr.label}
                            </Button>
                          ) : null}
                          {pr.personal_token ? (
                            <Button type="button" size="sm" variant="outline" onClick={() => setTokenFor(pr)}>
                              <KeyRoundIcon aria-hidden />
                              Use access token
                            </Button>
                          ) : null}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </>
      )}

      <TokenDialog formId={formId} provider={tokenFor} connections={connections} onClose={() => setTokenFor(null)} onDone={invalidate} />
      <ManualDialog formId={formId} open={manualOpen} onClose={() => setManualOpen(false)} onDone={invalidate} />
    </div>
  );
}

function TokenDialog({
  formId,
  provider,
  connections,
  onClose,
  onDone,
}: {
  formId: string;
  provider: CalendarProvider | null;
  connections: CalendarConnection[];
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const close = () => {
    setToken("");
    setError(null);
    onClose();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!provider) return;
    setPending(true);
    setError(null);
    try {
      const existing = connections.find((c) => c.provider === provider.key && c.status !== "connected" && c.can_remove);
      const connection = existing ?? (await api.post<{ data: CalendarConnection }>(`/public/forms/${formId}/calendars`, { provider: provider.key })).data;
      await api.post(`/public/forms/${formId}/calendars/${connection.id}/token`, { token: token.trim() });
      toast.success(`${provider.label} connected`);
      setToken("");
      await onDone();
      close();
    } catch (err) {
      const body = err instanceof ApiError ? (err.body as { result?: { message?: string } }) : null;
      setError(body?.result?.message ?? errorMessage(err));
      await onDone();
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={provider !== null} onOpenChange={(o) => !o && !pending && close()}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Connect {provider?.label} with an access token</DialogTitle>
            <DialogDescription>
              Create a personal access token in your {provider?.label} account settings (Integrations › API and webhooks) and paste it here. We verify it with{" "}
              {provider?.label} and store it encrypted. It is never shown again.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="calendar-token">Personal access token</Label>
            <Input
              id="calendar-token"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={token}
              aria-invalid={!!error || undefined}
              aria-describedby={error ? "calendar-token-error" : undefined}
              onChange={(e) => setToken(e.target.value)}
            />
            {error ? (
              <p id="calendar-token-error" className="text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || token.trim().length < 20}>
              {pending ? <Spinner /> : null}
              Verify and connect
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ManualDialog({ formId, open, onClose, onDone }: { formId: string; open: boolean; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  const close = () => {
    setName("");
    setUrl("");
    setErrors({});
    onClose();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    setErrors({});
    try {
      await api.post(`/public/forms/${formId}/calendars`, { provider: "manual", display_name: name || null, booking_url: url.trim() });
      toast.success("Booking link added");
      await onDone();
      close();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.errors).length) {
        setErrors(Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v[0] ?? ""])));
      } else {
        toast.error(errorMessage(err));
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !pending && close()}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Add a booking link</DialogTitle>
            <DialogDescription>Share a scheduling page we can send to interested prospects. It must start with https://.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="manual-name">Name (optional)</Label>
            <Input id="manual-name" value={name} placeholder="e.g. Sales team calendar" onChange={(e) => setName(e.target.value)} />
            {errors.display_name ? <p className="text-sm text-destructive">{errors.display_name}</p> : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="manual-url">Booking link</Label>
            <Input
              id="manual-url"
              type="url"
              inputMode="url"
              required
              placeholder="https://"
              value={url}
              aria-invalid={!!errors.booking_url || undefined}
              aria-describedby={errors.booking_url ? "manual-url-error" : undefined}
              onChange={(e) => setUrl(e.target.value)}
            />
            {errors.booking_url ? (
              <p id="manual-url-error" className="text-sm text-destructive" role="alert">
                {errors.booking_url}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || !url.trim()}>
              {pending ? <Spinner /> : null}
              Add link
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
