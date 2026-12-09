"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarDays, CheckCircle2, ExternalLink, KeyRound, Link2, ListChecks, MoreHorizontal, Pencil, Plug, PlugZap, Plus, RefreshCw, Trash2, Unplug } from "lucide-react";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError, SkeletonCards } from "@/components/app/query-state";
import { StatusBadge } from "@/components/app/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { CreateConnectionDialog, EditConnectionDialog, EventTypesDialog, TokenDialog } from "./calendar-dialogs";
import { resultMessage, type ActionResult, type CalendarConnection, type ProviderAvailability } from "./types";

const OAUTH_MESSAGES: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: "Calendar connected and verified." },
  denied: { ok: false, text: "The calendar provider authorization was cancelled or denied." },
  failed: { ok: false, text: "The calendar could not be connected. Check the connection for details and try again." },
  expired: { ok: false, text: "The authorization link expired. Start the connection again." },
};

/** Shows a toast for ?calendar=connected|denied|failed|expired after the OAuth round trip, then removes the parameter. Needs a Suspense boundary. */
export function OAuthReturnToast({ clientId }: { clientId: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const handled = useRef<string | null>(null);
  const status = params.get("calendar");

  useEffect(() => {
    if (!status || handled.current === status) return;
    handled.current = status;
    const m = OAUTH_MESSAGES[status];
    if (m) (m.ok ? toast.success : toast.error)(m.text);
    queryClient.invalidateQueries({ queryKey: ["client", clientId, "calendars"] });
    const next = new URLSearchParams(params.toString());
    next.delete("calendar");
    router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false });
  }, [status, params, router, pathname, queryClient, clientId]);

  return null;
}

export function CalendarManager({ clientId }: { clientId: string }) {
  const { can } = useAuth();
  const canManage = can("calendars.manage");
  const canView = canManage || can("calendars.view");
  const [creating, setCreating] = useState(false);
  const query = useQuery({
    queryKey: ["client", clientId, "calendars"],
    queryFn: () => api.get<{ data: CalendarConnection[]; meta: { providers: ProviderAvailability[] } }>(`/clients/${clientId}/calendars`),
    enabled: canView,
  });

  if (!canView) return <EmptyState title="Access restricted" description="You do not have permission to view calendars for this client." />;

  const providers = query.data?.meta.providers ?? [];
  const connections = query.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-0.5">
          <h2 className="text-base font-medium">Calendar connections</h2>
          <p className="text-sm text-muted-foreground">Calendars used to book meetings. Credentials are stored encrypted and never shown.</p>
        </div>
        {canManage ? (
          <Button size="sm" onClick={() => setCreating(true)} disabled={!query.data}>
            <Plus aria-hidden />
            Add calendar
          </Button>
        ) : null}
      </div>

      {query.isLoading ? (
        <SkeletonCards count={3} />
      ) : query.error ? (
        <QueryError error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <>
          <ProviderStatus providers={providers} />
          {connections.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="No calendars connected"
              description={canManage ? "Add a calendar, or wait for the client to connect one in their form." : "The client has not connected a calendar yet."}
            />
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {connections.map((c) => (
                <ConnectionCard key={c.id} clientId={clientId} connection={c} provider={providers.find((p) => p.key === c.provider)} canManage={canManage} />
              ))}
            </div>
          )}
        </>
      )}
      {query.data && canManage ? <CreateConnectionDialog clientId={clientId} open={creating} onOpenChange={setCreating} providers={providers} /> : null}
    </div>
  );
}

function ProviderStatus({ providers }: { providers: ProviderAvailability[] }) {
  if (!providers.length) return null;
  return (
    <div className="rounded-lg border p-4">
      <p className="mb-2 text-sm font-medium">Provider availability</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {providers.map((p) => (
          <li key={p.key} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{p.label}</span>
            {p.key === "manual" ? (
              <StatusBadge status="active" label="Always available" />
            ) : p.configured ? (
              <StatusBadge status="connected" label="Configured" />
            ) : p.personal_token ? (
              <StatusBadge status="pending" label="Token only (OAuth not configured)" />
            ) : (
              <StatusBadge status="disconnected" label="Not configured" />
            )}
          </li>
        ))}
      </ul>
      {providers.some((p) => p.key !== "manual" && !p.configured) ? (
        <p className="mt-2 text-xs text-muted-foreground">Providers that are not configured need OAuth credentials in Settings → Integrations before they can be connected.</p>
      ) : null}
    </div>
  );
}

type Dialogs = "token" | "edit" | "events" | "disconnect" | "delete" | null;

function ConnectionCard({ clientId, connection: c, provider, canManage }: { clientId: string; connection: CalendarConnection; provider?: ProviderAvailability; canManage: boolean }) {
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const base = `/clients/${clientId}/calendars/${c.id}`;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["client", clientId, "calendars"] });
  const isManual = c.provider === "manual";
  const canOAuth = !!provider?.oauth;
  const canToken = !!provider?.personal_token;

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };

  const connect = () =>
    run("connect", async () => {
      try {
        const res = await api.post<{ data: { authorization_url: string } }>(`${base}/connect`);
        window.location.assign(res.data.authorization_url);
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });

  const action = (key: "test" | "sync") =>
    run(key, async () => {
      try {
        const res = await api.post<{ result: ActionResult }>(`${base}/${key}`);
        (res.result.ok ? toast.success : toast.error)(res.result.message);
      } catch (e) {
        toast.error(resultMessage(e) ?? errorMessage(e));
      }
      await refresh();
    });

  const selectedTypes = c.event_types.filter((t) => t.is_selected);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <CardTitle className="truncate text-sm font-medium">{c.display_name || c.provider_label}</CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-1.5">
              {c.provider_label}
              {c.account_email ? <span>· {c.account_email}</span> : null}
            </CardDescription>
          </div>
          {canManage ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label={`More actions for ${c.display_name || c.provider_label}`}>
                  <MoreHorizontal aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setDialog("edit")}>
                  <Pencil aria-hidden />
                  Edit
                </DropdownMenuItem>
                {!isManual ? (
                  <DropdownMenuItem onSelect={() => setDialog("events")}>
                    <ListChecks aria-hidden />
                    Select event types
                  </DropdownMenuItem>
                ) : null}
                {c.has_credentials ? (
                  <DropdownMenuItem onSelect={() => setDialog("disconnect")}>
                    <Unplug aria-hidden />
                    Disconnect
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => setDialog("delete")}>
                  <Trash2 aria-hidden />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1.5 pt-1">
          <StatusBadge status={c.status} />
          {c.is_verified ? (
            <Badge variant="outline" className="gap-1 font-normal text-success">
              <CheckCircle2 className="size-3" aria-hidden />
              Verified
            </Badge>
          ) : null}
          {!c.is_enabled ? (
            <Badge variant="outline" className="font-normal">
              Disabled
            </Badge>
          ) : null}
          {c.is_test ? (
            <Badge variant="outline" className="font-normal">
              Test
            </Badge>
          ) : null}
          {c.has_credentials ? (
            <Badge variant="outline" className="gap-1 font-normal">
              <KeyRound className="size-3" aria-hidden />
              Credentials stored
            </Badge>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5">
          <dt className="text-muted-foreground">Last tested</dt>
          <dd>{formatDateTime(c.last_tested_at)}</dd>
          <dt className="text-muted-foreground">Last synced</dt>
          <dd>{formatDateTime(c.last_synced_at)}</dd>
          <dt className="text-muted-foreground">Priority</dt>
          <dd>{c.priority}</dd>
          {!isManual ? (
            <>
              <dt className="text-muted-foreground">Event types</dt>
              <dd>
                {c.event_types.length ? `${selectedTypes.length} of ${c.event_types.length} selected` : "None synced"}
              </dd>
            </>
          ) : null}
        </dl>
        {c.booking_url ? (
          <a href={c.booking_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-info underline-offset-4 hover:underline">
            <Link2 className="size-3.5" aria-hidden />
            Booking link
            <ExternalLink className="size-3" aria-hidden />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        ) : null}
        {c.last_error ? <p className="rounded-md bg-destructive/10 p-2 text-destructive">{c.last_error}</p> : null}
        {!isManual && !c.has_credentials && !canOAuth && !canToken ? (
          <p className="text-muted-foreground">{c.provider_label} is not configured. An administrator must add OAuth credentials in Settings → Integrations before this calendar can connect.</p>
        ) : null}

        {canManage ? (
          <div className="flex flex-wrap gap-2 pt-1">
            {!isManual && canOAuth ? (
              <Button size="sm" variant={c.has_credentials ? "outline" : "default"} onClick={connect} disabled={!!busy}>
                {busy === "connect" ? <Spinner /> : <Plug aria-hidden />}
                {c.has_credentials ? "Reconnect" : "Connect"}
              </Button>
            ) : null}
            {canToken ? (
              <Button size="sm" variant="outline" onClick={() => setDialog("token")} disabled={!!busy}>
                <KeyRound aria-hidden />
                {c.has_credentials ? "Replace token" : "Enter personal token"}
              </Button>
            ) : null}
            <Button size="sm" variant="outline" onClick={() => action("test")} disabled={!!busy || (!isManual && !c.has_credentials)}>
              {busy === "test" ? <Spinner /> : <PlugZap aria-hidden />}
              Test
            </Button>
            {!isManual ? (
              <Button size="sm" variant="outline" onClick={() => action("sync")} disabled={!!busy || !c.has_credentials}>
                {busy === "sync" ? <Spinner /> : <RefreshCw aria-hidden />}
                Sync event types
              </Button>
            ) : null}
          </div>
        ) : null}
      </CardContent>

      {canToken ? <TokenDialog clientId={clientId} connection={c} open={dialog === "token"} onOpenChange={(o) => setDialog(o ? "token" : null)} /> : null}
      <EditConnectionDialog clientId={clientId} connection={c} open={dialog === "edit"} onOpenChange={(o) => setDialog(o ? "edit" : null)} />
      {dialog === "events" ? <EventTypesDialog clientId={clientId} connection={c} open onOpenChange={(o) => setDialog(o ? "events" : null)} /> : null}
      <ConfirmDialog
        open={dialog === "disconnect"}
        onOpenChange={(o) => setDialog(o ? "disconnect" : null)}
        title="Disconnect this calendar?"
        description="Stored credentials are deleted. Meetings can no longer be booked through this calendar until it is connected again."
        confirmLabel="Disconnect"
        destructive
        onConfirm={async () => {
          try {
            await api.post(`${base}/disconnect`);
            toast.success("Calendar disconnected.");
            await refresh();
          } catch (e) {
            toast.error(errorMessage(e));
            throw e;
          }
        }}
      />
      <ConfirmDialog
        open={dialog === "delete"}
        onOpenChange={(o) => setDialog(o ? "delete" : null)}
        title="Delete this calendar?"
        description="The connection is disconnected and removed. Routing rules that target it will need a new calendar."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          try {
            await api.delete(base);
            toast.success("Calendar deleted.");
            await refresh();
          } catch (e) {
            toast.error(errorMessage(e));
            throw e;
          }
        }}
      />
    </Card>
  );
}
