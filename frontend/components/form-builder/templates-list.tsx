"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Copy, FileText, Lock, MoreHorizontal, Plus } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { StatusBadge } from "@/components/app/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, type Envelope } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate, formatRelative, humanize } from "@/lib/format";
import { CreateTemplateDialog, DuplicateTemplateDialog } from "./template-dialogs";
import type { TemplateSummary } from "./types";

type KindFilter = "all" | "onboarding" | "infrastructure";

export function TemplatesList() {
  const router = useRouter();
  const { can } = useAuth();
  const canManage = can("templates.manage");
  const [kind, setKind] = useState<KindFilter>("all");
  const [status, setStatus] = useState<"active" | "archived">("active");
  const [createOpen, setCreateOpen] = useState(false);
  const [duplicating, setDuplicating] = useState<TemplateSummary | null>(null);

  const params = { status, ...(kind === "all" ? {} : { kind }) };
  const query = useQuery({
    queryKey: ["form-templates", params],
    queryFn: () => api.get<Envelope<TemplateSummary[]>>("/form-templates", params).then((r) => r.data),
  });

  return (
    <div>
      <PageHeader
        title="Form builder"
        description="Design the onboarding and infrastructure forms clients complete. Published versions are immutable; edits go into a draft."
        actions={
          canManage ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus aria-hidden />
              New template
            </Button>
          ) : null
        }
      />

      {!canManage ? (
        <Alert className="mb-6">
          <Lock aria-hidden />
          <AlertTitle>Read-only access</AlertTitle>
          <AlertDescription>
            Creating, editing, duplicating and publishing templates requires the “Manage form templates” permission. Ask a
            super administrator if you need it.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs value={kind} onValueChange={(v) => setKind(v as KindFilter)}>
          <TabsList aria-label="Filter by form kind">
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="onboarding">Onboarding</TabsTrigger>
            <TabsTrigger value="infrastructure">Infrastructure</TabsTrigger>
          </TabsList>
        </Tabs>
        <Tabs value={status} onValueChange={(v) => setStatus(v as "active" | "archived")}>
          <TabsList aria-label="Filter by status">
            <TabsTrigger value="active">Active</TabsTrigger>
            <TabsTrigger value="archived">Archived</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {query.isLoading ? (
        <SkeletonRows rows={5} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : !query.data?.length ? (
        <EmptyState
          icon={FileText}
          title={status === "archived" ? "No archived templates" : "No templates yet"}
          description={
            status === "archived"
              ? "Archived templates appear here."
              : canManage
                ? "Create a template to start designing a client form."
                : "No form templates have been created."
          }
          action={
            canManage && status === "active" ? (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus aria-hidden />
                New template
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="overflow-hidden rounded-lg border">
          <Table>
            <caption className="sr-only">Form templates</caption>
            <TableHeader>
              <TableRow>
                <TableHead>Template</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Published</TableHead>
                <TableHead className="hidden md:table-cell">Clients</TableHead>
                <TableHead className="hidden md:table-cell">Updated</TableHead>
                <TableHead className="w-12">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {query.data.map((t) => (
                <TableRow
                  key={t.id}
                  className="cursor-pointer"
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest("a,button,[role=menuitem]")) return;
                    router.push(`/admin/form-builder/${t.id}`);
                  }}
                >
                  <TableCell className="max-w-72">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/admin/form-builder/${t.id}`} className="font-medium hover:underline focus-visible:underline">
                        {t.name}
                      </Link>
                      {t.is_default ? <Badge variant="secondary">Default</Badge> : null}
                    </div>
                    {t.description ? <p className="truncate text-xs text-muted-foreground">{t.description}</p> : null}
                  </TableCell>
                  <TableCell>{humanize(t.kind)}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={t.status} />
                      {t.draft_version ? (
                        <StatusBadge status="draft" tone="warning" label="Unpublished changes" />
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell>
                    {t.published_version ? (
                      <span className="text-sm">
                        v{t.published_version.version_number}
                        <span className="block text-xs text-muted-foreground">{formatDate(t.published_version.published_at)}</span>
                      </span>
                    ) : (
                      <span className="text-sm text-muted-foreground">Never published</span>
                    )}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{t.instances_count}</TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground md:table-cell">{formatRelative(t.updated_at)}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${t.name}`}>
                          <MoreHorizontal aria-hidden />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                          <Link href={`/admin/form-builder/${t.id}`}>
                            <FileText aria-hidden />
                            {canManage ? "Open editor" : "View"}
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={!canManage} onSelect={() => setDuplicating(t)}>
                          <Copy aria-hidden />
                          Duplicate
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {canManage ? (
        <>
          <CreateTemplateDialog open={createOpen} onOpenChange={setCreateOpen} />
          <DuplicateTemplateDialog template={duplicating} onOpenChange={(v) => !v && setDuplicating(null)} />
        </>
      ) : null}
    </div>
  );
}
