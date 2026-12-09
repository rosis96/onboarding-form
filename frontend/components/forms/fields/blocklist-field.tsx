"use client";

import { useEffect, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2Icon, LockIcon, SearchIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, api, errorMessage } from "@/lib/api";
import { formatDateTime, humanize } from "@/lib/format";
import type { BlocklistEntry, BlocklistMeta } from "@/lib/forms/public-types";
import { useFormRuntime } from "../runtime";
import { BlocklistFileImport, BlocklistPasteImport } from "./blocklist-import";
import { CategorySelect, TYPE_LABELS, TypeSelect } from "./blocklist-shared";
import type { FieldProps } from "./types";

type ListResponse = { data: BlocklistEntry[]; meta: BlocklistMeta };

const ALL = "__all__";


function countsOf(meta: BlocklistMeta | undefined): Record<string, number> {
  const c = meta?.counts;
  return c && !Array.isArray(c) ? (c as Record<string, number>) : {};
}

/** Client blocklist manager backed by the public blocklist endpoints. */
export function BlocklistField(p: FieldProps) {
  const { adapter } = useFormRuntime();
  const formId = adapter.formId!;
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string>(ALL);
  const [tab, setTab] = useState("list");

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const params = { page, per_page: 25, search: search || undefined, category: category === ALL ? undefined : category };
  const query = useQuery({
    queryKey: ["public-form", formId, "blocklist", params],
    queryFn: () => api.get<ListResponse>(`/public/forms/${formId}/blocklist`, params),
    placeholderData: keepPreviousData,
  });
  const meta = query.data?.meta;
  const categories = meta?.categories ?? {};
  const counts = countsOf(meta);
  const total = Object.values(counts).reduce((a, b) => a + Number(b), 0);
  const invalidate = () => qc.invalidateQueries({ queryKey: ["public-form", formId, "blocklist"] });

  const remove = async (entry: BlocklistEntry) => {
    try {
      const res = await api.post<{ data: { deleted: number; skipped_protected: number } }>(`/public/forms/${formId}/blocklist/delete`, { ids: [entry.id] });
      if (res.data.deleted) toast.success("Entry removed");
      else toast.error("This entry is protected and could not be removed.");
      await invalidate();
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
  };

  const confirmComplete = async () => {
    try {
      await api.post(`/public/forms/${formId}/blocklist/complete`);
      toast.success("Thank you. Your blocklist is confirmed as complete.");
      await invalidate();
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
  };

  return (
    <div className="space-y-4" id={p.id} tabIndex={-1}>
      {query.isPending ? (
        <SkeletonRows rows={4} />
      ) : query.error && !query.data ? (
        <QueryError error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <>
          <div className="rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm">
                <span className="font-medium">{total.toLocaleString()}</span> {total === 1 ? "entry" : "entries"} on your blocklist
              </p>
              {meta?.confirmed_at ? (
                <span className="inline-flex items-center gap-1.5 text-sm text-success">
                  <CheckCircle2Icon className="size-4" aria-hidden />
                  Confirmed complete {formatDateTime(meta.confirmed_at)}
                </span>
              ) : null}
            </div>
            {total > 0 ? (
              <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Entries by category">
                {Object.entries(counts).map(([cat, n]) => (
                  <li key={cat}>
                    <button
                      type="button"
                      className="inline-flex min-h-6 items-center gap-1 rounded-md border px-2 text-xs hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-pressed:bg-secondary aria-pressed:font-medium"
                      aria-pressed={category === cat}
                      onClick={() => {
                        setCategory(category === cat ? ALL : cat);
                        setPage(1);
                        setTab("list");
                      }}
                    >
                      {categories[cat] ?? humanize(cat)} <span className="text-muted-foreground">{Number(n).toLocaleString()}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {!p.disabled ? (
              <div className="mt-3">
                <ConfirmDialog
                  title="Confirm your blocklist is complete?"
                  description="You are confirming you have added every company and contact we should never contact. You can still add entries later."
                  confirmLabel="Confirm"
                  onConfirm={confirmComplete}
                  trigger={
                    <Button type="button" variant={meta?.confirmed_at ? "outline" : "default"} size="sm">
                      {meta?.confirmed_at ? "Confirm again" : "Confirm my blocklist is complete"}
                    </Button>
                  }
                />
              </div>
            ) : null}
          </div>

          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="flex h-auto w-full flex-wrap justify-start">
              <TabsTrigger value="list">Entries</TabsTrigger>
              {!p.disabled ? (
                <>
                  <TabsTrigger value="add">Add one</TabsTrigger>
                  <TabsTrigger value="upload">Upload file</TabsTrigger>
                  <TabsTrigger value="paste">Paste a list</TabsTrigger>
                </>
              ) : null}
            </TabsList>

            <TabsContent value="list" className="mt-3 space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <Input
                    type="search"
                    aria-label="Search blocklist"
                    placeholder="Search entries"
                    className="pl-8"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                  />
                </div>
                <Select
                  value={category}
                  onValueChange={(v) => {
                    setCategory(v);
                    setPage(1);
                  }}
                >
                  <SelectTrigger className="w-full sm:w-56" aria-label="Filter by category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>All categories</SelectItem>
                    {Object.entries(categories).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {query.error ? <QueryError error={query.error} onRetry={() => query.refetch()} /> : null}
              {(query.data?.data.length ?? 0) === 0 ? (
                <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                  {search || category !== ALL ? "No entries match your search." : "Your blocklist is empty. Add entries one at a time, upload a file or paste a list."}
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border" aria-busy={query.isFetching}>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Entry</TableHead>
                        <TableHead className="hidden sm:table-cell">Category</TableHead>
                        <TableHead className="w-12">
                          <span className="sr-only">Actions</span>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {query.data?.data.map((e) => (
                        <TableRow key={e.id}>
                          <TableCell className="max-w-0 min-w-40">
                            <p className="truncate font-medium" title={e.original_value}>
                              {e.normalized_value || e.original_value}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {TYPE_LABELS[e.entry_type] ?? humanize(e.entry_type)}
                              <span className="sm:hidden"> · {categories[e.category] ?? humanize(e.category)}</span>
                              {e.added_by_type !== "client" ? " · Added by our team" : null}
                            </p>
                          </TableCell>
                          <TableCell className="hidden text-sm sm:table-cell">{categories[e.category] ?? humanize(e.category)}</TableCell>
                          <TableCell>
                            {e.can_remove && !p.disabled ? (
                              <ConfirmDialog
                                title="Remove this entry?"
                                description={`${e.original_value} will be removed from your blocklist.`}
                                destructive
                                confirmLabel="Remove"
                                onConfirm={() => remove(e)}
                                trigger={
                                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${e.original_value}`}>
                                    <Trash2Icon aria-hidden />
                                  </Button>
                                }
                              />
                            ) : !e.can_remove ? (
                              <span
                                className="inline-flex size-7 items-center justify-center text-muted-foreground"
                                title={
                                  e.is_protected
                                    ? "Opt-out records are protected and cannot be removed."
                                    : "Added by our team. Ask your account manager to remove it."
                                }
                              >
                                <LockIcon className="size-3.5" aria-hidden />
                                <span className="sr-only">
                                  {e.is_protected ? "Protected opt-out record: cannot be removed." : "Added by our team: ask your account manager to remove it."}
                                </span>
                              </span>
                            ) : null}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                <LockIcon className="mr-1 inline size-3" aria-hidden />
                You can remove entries you added. Opt-out records are protected, and entries our team added can only be removed by your account manager.
              </p>
              {meta && meta.last_page > 1 ? (
                <div className="flex items-center justify-between gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={page <= 1 || query.isFetching} onClick={() => setPage(page - 1)}>
                    Previous
                  </Button>
                  <span className="text-sm text-muted-foreground">
                    Page {meta.current_page} of {meta.last_page} · {meta.total.toLocaleString()} total
                  </span>
                  <Button type="button" variant="outline" size="sm" disabled={page >= meta.last_page || query.isFetching} onClick={() => setPage(page + 1)}>
                    Next
                  </Button>
                </div>
              ) : null}
            </TabsContent>

            {!p.disabled ? (
              <>
                <TabsContent value="add" className="mt-3">
                  <AddEntryForm formId={formId} categories={categories} types={meta?.types ?? []} onDone={invalidate} />
                </TabsContent>
                <TabsContent value="upload" className="mt-3">
                  <BlocklistFileImport formId={formId} categories={categories} onDone={() => { void invalidate(); setTab("list"); }} />
                </TabsContent>
                <TabsContent value="paste" className="mt-3">
                  <BlocklistPasteImport formId={formId} categories={categories} types={meta?.types ?? []} onDone={() => { void invalidate(); setTab("list"); }} />
                </TabsContent>
              </>
            ) : null}
          </Tabs>
        </>
      )}
    </div>
  );
}

function AddEntryForm({
  formId,
  categories,
  types,
  onDone,
}: {
  formId: string;
  categories: Record<string, string>;
  types: string[];
  onDone: () => Promise<unknown>;
}) {
  const [value, setValue] = useState("");
  const [category, setCategory] = useState("existing_customer");
  const [type, setType] = useState("auto");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      await api.post(`/public/forms/${formId}/blocklist`, { value: value.trim(), category, entry_type: type, notes: notes.trim() || null });
      toast.success("Added to your blocklist");
      setValue("");
      setNotes("");
      await onDone();
    } catch (err) {
      setError(err instanceof ApiError ? (err.field("value") ?? errorMessage(err)) : errorMessage(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border p-3">
      <div className="space-y-1.5">
        <Label htmlFor="bl-value">Company, domain, email or LinkedIn URL</Label>
        <Input
          id="bl-value"
          required
          value={value}
          placeholder="e.g. acme.com"
          aria-invalid={!!error || undefined}
          aria-describedby={error ? "bl-value-error" : undefined}
          onChange={(e) => setValue(e.target.value)}
        />
        {error ? (
          <p id="bl-value-error" className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <CategorySelect id="bl-category" value={category} onChange={setCategory} categories={categories} />
        <TypeSelect id="bl-type" value={type} onChange={setType} types={types} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="bl-notes">Notes (optional)</Label>
        <Textarea id="bl-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      {category === "unsubscribed" ? (
        <p className="text-xs text-muted-foreground">
          <Badge variant="secondary" className="mr-1">
            Protected
          </Badge>
          Unsubscribed contacts are protected opt-out records and cannot be removed later.
        </p>
      ) : null}
      <Button type="submit" disabled={pending || !value.trim()}>
        {pending ? <Spinner /> : null}
        Add entry
      </Button>
    </form>
  );
}
