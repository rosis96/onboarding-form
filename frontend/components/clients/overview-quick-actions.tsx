"use client";

import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ClipboardCheck, Copy, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { api, errorMessage, type Envelope } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatRelative, humanize } from "@/lib/format";
import type { AccessLink, FormKind } from "@/lib/types";

const KINDS: FormKind[] = ["onboarding", "infrastructure"];

export function OverviewQuickActions({ clientId, archived, primaryEmail }: { clientId: string; archived: boolean; primaryEmail: string | null }) {
  const { can } = useAuth();
  const canLinks = can("clients.links.manage");
  const canReview = can("submissions.view");

  const links = useQuery({
    queryKey: ["client", clientId, "links"],
    queryFn: async () => (await api.get<Envelope<AccessLink[]>>(`/clients/${clientId}/links`)).data,
    enabled: canLinks,
  });

  const copy = useMutation({
    mutationFn: async (link: AccessLink) => {
      const res = await api.post<Envelope<{ url: string }>>(`/clients/${clientId}/links/${link.id}/reveal`);
      await navigator.clipboard.writeText(res.data.url);
    },
    onSuccess: () => toast.success("Link copied. This access was logged."),
    onError: (e) => toast.error(errorMessage(e, "Could not copy the link.")),
  });

  const send = useMutation({
    mutationFn: (link: AccessLink) => api.post(`/clients/${clientId}/links/${link.id}/send`, {}),
    onSuccess: () => toast.success(`Invitation sent to ${primaryEmail ?? "the primary contact"}`),
    onError: (e) => toast.error(errorMessage(e)),
  });

  const activeLink = (kind: FormKind) => links.data?.find((l) => l.kind === kind && l.status === "active") ?? null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base font-medium">Quick actions</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {canReview ? (
          <div className="flex flex-wrap gap-2">
            {KINDS.map((kind) => (
              <Button key={kind} asChild variant="outline" size="sm">
                <Link href={`/admin/clients/${clientId}/${kind}`}>
                  <ClipboardCheck aria-hidden />
                  Review {kind}
                </Link>
              </Button>
            ))}
          </div>
        ) : null}

        {canLinks ? (
          links.isPending ? (
            <Skeleton className="h-16 w-full" />
          ) : links.isError ? (
            <p className="text-sm text-destructive">Could not load access links: {errorMessage(links.error)}</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {KINDS.map((kind) => {
                const link = activeLink(kind);
                return (
                  <li key={kind} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 text-sm">
                      <p className="font-medium">{humanize(kind)} link</p>
                      <p className="text-xs text-muted-foreground">
                        {link
                          ? `Ends ${link.token_hint} · last sent ${link.last_sent_at ? formatRelative(link.last_sent_at) : "never"}`
                          : archived
                            ? "Links are revoked while the client is archived."
                            : "No active link."}
                      </p>
                    </div>
                    {link ? (
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" disabled={copy.isPending} onClick={() => copy.mutate(link)}>
                          <Copy aria-hidden />
                          Copy link
                        </Button>
                        {primaryEmail ? (
                          <ConfirmDialog
                            trigger={
                              <Button size="sm" variant="outline">
                                <Send aria-hidden />
                                Resend
                              </Button>
                            }
                            title={`Resend the ${kind} link?`}
                            description={`An email with the secure link will be sent to ${primaryEmail}.`}
                            confirmLabel="Send email"
                            onConfirm={() => send.mutateAsync(link)}
                          />
                        ) : (
                          <Button size="sm" variant="outline" disabled title="Add a primary contact email first">
                            <Send aria-hidden />
                            Resend (no email)
                          </Button>
                        )}
                      </div>
                    ) : !archived ? (
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/admin/clients/${clientId}/settings`}>Create link in Settings</Link>
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )
        ) : (
          <p className="text-xs text-muted-foreground">Managing access links requires the access link permission.</p>
        )}
      </CardContent>
    </Card>
  );
}
