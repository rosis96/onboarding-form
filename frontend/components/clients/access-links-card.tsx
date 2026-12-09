"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, Link2, MoreHorizontal, Plus } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api, errorMessage, type Envelope } from "@/lib/api";
import { formatDateTime, formatRelative, humanize } from "@/lib/format";
import type { AccessLink, FormKind } from "@/lib/types";
import { CreateLinkDialog, EditLinkDialog, RevealedUrlDialog, SendLinkDialog } from "@/components/clients/access-links-dialogs";
import type { ClientDetail } from "@/components/clients/types";

type Pending = { type: "regenerate" | "revoke" | "edit" | "send"; link: AccessLink } | null;

export function AccessLinksCard({ client, onChanged }: { client: ClientDetail; onChanged: () => Promise<unknown> }) {
  const queryClient = useQueryClient();
  const key = ["client", client.id, "links"];
  const linksQuery = useQuery({
    queryKey: key,
    queryFn: () => api.get<Envelope<AccessLink[]>>(`/clients/${client.id}/links`).then((r) => r.data),
  });
  const [createOpen, setCreateOpen] = useState(false);
  const [revealed, setRevealed] = useState<{ url: string; kind: string } | null>(null);
  const [pending, setPending] = useState<Pending>(null);

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: key });
    await queryClient.invalidateQueries({ queryKey: ["client", client.id, "overview"] });
    await onChanged();
  };

  const base = `/clients/${client.id}/links`;

  const create = async (body: { kind: FormKind; expires_at: string | null; require_otp: boolean }) => {
    const res = await api.post<Envelope<AccessLink & { url: string }>>(base, body);
    setCreateOpen(false);
    setRevealed({ url: res.data.url, kind: body.kind });
    toast.success("Access link created.");
    await invalidate();
  };

  const regenerate = async (link: AccessLink) => {
    try {
      const res = await api.post<Envelope<AccessLink & { url: string }>>(`${base}/${link.id}/regenerate`);
      setRevealed({ url: res.data.url, kind: link.kind });
      toast.success("Link regenerated. The previous link no longer works.");
      await invalidate();
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
  };

  const revoke = async (link: AccessLink) => {
    try {
      await api.post(`${base}/${link.id}/revoke`);
      toast.success("Link revoked.");
      await invalidate();
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
  };

  const setEnabled = async (link: AccessLink, enabled: boolean) => {
    try {
      await api.patch(`${base}/${link.id}`, { enabled });
      toast.success(enabled ? "Link enabled." : "Link disabled. Open sessions were signed out.");
      await invalidate();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const copyLink = async (link: AccessLink) => {
    try {
      const res = await api.post<Envelope<{ url: string }>>(`${base}/${link.id}/reveal`);
      try {
        await navigator.clipboard.writeText(res.data.url);
        toast.success("Link copied. This access was logged.");
      } catch {
        // Clipboard blocked: show it once in the dialog instead (cleared on close).
        setRevealed({ url: res.data.url, kind: link.kind });
      }
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const links = linksQuery.data ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base font-medium">Access links</CardTitle>
        <CardDescription>Secure links the client uses to open their forms. Only a short hint of each link is stored for display.</CardDescription>
        <CardAction>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus aria-hidden />
            New link
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {linksQuery.isLoading ? (
          <SkeletonRows rows={3} />
        ) : linksQuery.isError ? (
          <QueryError error={linksQuery.error} onRetry={() => linksQuery.refetch()} />
        ) : links.length === 0 ? (
          <EmptyState icon={Link2} title="No access links" description="Create a link to invite the client to a form." />
        ) : (
          <ul className="divide-y rounded-lg border">
            {links.map((link) => {
              const usable = link.status === "active";
              return (
                <li key={link.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{humanize(link.kind)}</span>
                      <StatusBadge status={link.status} />
                      <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground" aria-label={`Link ending ${link.token_hint}`}>
                        {link.token_hint}
                      </code>
                      {link.require_otp ? (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <KeyRound className="size-3" aria-hidden />
                          Verification code required
                        </span>
                      ) : null}
                    </div>
                    <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-xs text-muted-foreground sm:grid-cols-2">
                      <div>
                        <dt className="inline">Expires: </dt>
                        <dd className="inline">{link.expires_at ? formatDateTime(link.expires_at) : "Never"}</dd>
                      </div>
                      <div>
                        <dt className="inline">Last opened: </dt>
                        <dd className="inline">
                          {link.last_accessed_at ? formatRelative(link.last_accessed_at) : "Never"} ({link.access_count} total)
                        </dd>
                      </div>
                      <div>
                        <dt className="inline">Last emailed: </dt>
                        <dd className="inline">{link.last_sent_at ? formatDateTime(link.last_sent_at) : "Never"}</dd>
                      </div>
                      <div>
                        <dt className="inline">Form: </dt>
                        <dd className="inline">
                          {link.form ? `${humanize(link.form.status)} · ${link.form.progress}%` : "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline">Created: </dt>
                        <dd className="inline">{formatDateTime(link.created_at)}</dd>
                      </div>
                      {link.revoked_at ? (
                        <div>
                          <dt className="inline">Revoked: </dt>
                          <dd className="inline">{formatDateTime(link.revoked_at)}</dd>
                        </div>
                      ) : null}
                    </dl>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {usable ? (
                      <Button size="sm" variant="outline" onClick={() => copyLink(link)}>
                        <Copy aria-hidden />
                        Copy link
                      </Button>
                    ) : null}
                    {link.status !== "revoked" ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="icon-sm" variant="ghost" aria-label={`More actions for ${link.kind} link ${link.token_hint}`}>
                            <MoreHorizontal aria-hidden />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem disabled={!usable} onSelect={() => setPending({ type: "send", link })}>
                            Send by email
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setPending({ type: "edit", link })}>Edit expiry and verification</DropdownMenuItem>
                          {link.status === "disabled" ? (
                            <DropdownMenuItem onSelect={() => setEnabled(link, true)}>Enable</DropdownMenuItem>
                          ) : link.status === "active" ? (
                            <DropdownMenuItem onSelect={() => setEnabled(link, false)}>Disable</DropdownMenuItem>
                          ) : null}
                          <DropdownMenuItem onSelect={() => setPending({ type: "regenerate", link })}>Regenerate</DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onSelect={() => setPending({ type: "revoke", link })}>
                            Revoke
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>

      <CreateLinkDialog open={createOpen} onOpenChange={setCreateOpen} onCreate={create} />
      <RevealedUrlDialog url={revealed?.url ?? null} kind={revealed?.kind} onClose={() => setRevealed(null)} />

      <ConfirmDialog
        open={pending?.type === "regenerate"}
        onOpenChange={(o) => !o && setPending(null)}
        title="Regenerate this link?"
        description="A new link is created and the current one stops working immediately. Anyone using the old link will need the new one."
        confirmLabel="Regenerate"
        onConfirm={async () => {
          if (pending?.type === "regenerate") await regenerate(pending.link);
        }}
      />
      <ConfirmDialog
        open={pending?.type === "revoke"}
        onOpenChange={(o) => !o && setPending(null)}
        title="Revoke this link?"
        description="The client will no longer be able to open the form with this link. Their saved answers are kept."
        confirmLabel="Revoke link"
        destructive
        onConfirm={async () => {
          if (pending?.type === "revoke") await revoke(pending.link);
        }}
      />
      {pending?.type === "edit" ? (
        <EditLinkDialog
          link={pending.link}
          onClose={() => setPending(null)}
          onSave={async (body) => {
            await api.patch(`${base}/${pending.link.id}`, body);
            toast.success("Link settings saved.");
            setPending(null);
            await invalidate();
          }}
        />
      ) : null}
      {pending?.type === "send" ? (
        <SendLinkDialog
          link={pending.link}
          defaultEmail={client.primary_contact_email}
          defaultName={client.primary_contact_name}
          onClose={() => setPending(null)}
          onSend={async (body) => {
            await api.post(`${base}/${pending.link.id}/send`, body);
            toast.success("Email queued to the client.");
            setPending(null);
            await invalidate();
          }}
        />
      ) : null}
    </Card>
  );
}
