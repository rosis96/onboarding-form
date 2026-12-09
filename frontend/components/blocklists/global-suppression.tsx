"use client";

import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Search, ShieldBan, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError } from "@/components/app/query-state";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { api, applyFieldErrors, errorMessage, type Paginated } from "@/lib/api";
import { formatDate, humanize } from "@/lib/format";
import { useDebounced } from "@/components/records/record-manager";
import { ENTRY_TYPE_LABELS, ENTRY_TYPES, SUPPRESSION_REASONS, type GlobalSuppressionEntry } from "./types";

/** Global suppression rules (opt-outs that apply to every client). Requires suppression.manage. */
export function GlobalSuppression() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(50);
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput);
  const [adding, setAdding] = useState(false);
  const [toDelete, setToDelete] = useState<GlobalSuppressionEntry | null>(null);

  const params = { page, per_page: perPage, search: search || undefined };
  const query = useQuery({
    queryKey: ["suppression", params],
    queryFn: () => api.get<Paginated<GlobalSuppressionEntry>>("/suppression", params),
    placeholderData: keepPreviousData,
  });

  const remove = async (entry: GlobalSuppressionEntry) => {
    try {
      await api.delete(`/suppression/${entry.id}`, { confirm: true });
      toast.success("Suppression rule removed.");
      await queryClient.invalidateQueries({ queryKey: ["suppression"] });
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
  };

  const columns: DataTableColumn<GlobalSuppressionEntry>[] = [
    {
      id: "value",
      header: "Value",
      meta: { label: "Value" },
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.normalized_value}</div>
          {row.original.original_value !== row.original.normalized_value ? <div className="text-xs text-muted-foreground">{row.original.original_value}</div> : null}
        </div>
      ),
    },
    { id: "entry_type", header: "Type", meta: { label: "Type" }, cell: ({ row }) => ENTRY_TYPE_LABELS[row.original.entry_type] ?? humanize(row.original.entry_type) },
    { id: "reason", header: "Reason", meta: { label: "Reason" }, cell: ({ row }) => humanize(row.original.reason) },
    { id: "notes", header: "Notes", meta: { label: "Notes" }, cell: ({ row }) => <span className="line-clamp-2 max-w-sm">{row.original.notes ?? "—"}</span> },
    { id: "created_at", header: "Added", meta: { label: "Added" }, cell: ({ row }) => formatDate(row.original.created_at) },
    {
      id: "_actions",
      header: () => <span className="sr-only">Actions</span>,
      enableHiding: false,
      meta: { cellClassName: "w-12 text-right" },
      cell: ({ row }) => (
        <Button variant="ghost" size="icon-sm" aria-label={`Remove ${row.original.normalized_value}`} onClick={() => setToDelete(row.original)}>
          <Trash2 aria-hidden />
        </Button>
      ),
    },
  ];

  const meta = query.data?.meta;

  return (
    <section className="space-y-4" aria-label="Global suppression list">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-0.5">
          <h2 className="text-base font-medium">Global suppression list</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Opt-outs, legal requests and complaints that apply to every client. These rules are checked in addition to each client&apos;s own blocklist and are never removed by client
            edits.
          </p>
        </div>
        <Button size="sm" onClick={() => setAdding(true)}>
          <Plus aria-hidden />
          Add suppression rule
        </Button>
      </div>
      {query.error ? (
        <QueryError error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          data={query.data?.data ?? []}
          getRowId={(r) => r.id}
          isLoading={query.isLoading}
          page={meta?.current_page ?? page}
          lastPage={meta?.last_page ?? 1}
          total={meta?.total}
          perPage={perPage}
          onPageChange={setPage}
          onPerPageChange={(n) => {
            setPerPage(n);
            setPage(1);
          }}
          caption="Global suppression rules"
          toolbar={
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setPage(1);
                }}
                placeholder="Search values"
                aria-label="Search suppression rules"
                className="pl-8"
              />
            </div>
          }
          empty={<EmptyState icon={ShieldBan} className="border-0" title={search ? "No matching rules" : "No global suppression rules"} description="Rules you add apply to every client." />}
        />
      )}
      <AddSuppressionDialog open={adding} onOpenChange={setAdding} />
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Remove this suppression rule?"
        description={toDelete ? `${toDelete.normalized_value} could be contacted again for every client. Only do this if the opt-out was recorded in error.` : undefined}
        destructive
        confirmText={toDelete ? "REMOVE" : undefined}
        confirmLabel="Remove rule"
        onConfirm={async () => {
          if (toDelete) await remove(toDelete);
          setToDelete(null);
        }}
      />
    </section>
  );
}

type Values = { value: string; entry_type: string; reason: string; notes: string };

function AddSuppressionDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const queryClient = useQueryClient();
  const form = useForm<Values>({ defaultValues: { value: "", entry_type: "auto", reason: "opt_out", notes: "" } });
  const { errors, isSubmitting } = form.formState;
  const submit = form.handleSubmit(async (v) => {
    try {
      await api.post("/suppression", { value: v.value.trim(), entry_type: v.entry_type, reason: v.reason, notes: v.notes.trim() || null });
      toast.success("Suppression rule added.");
      await queryClient.invalidateQueries({ queryKey: ["suppression"] });
      form.reset();
      onOpenChange(false);
    } catch (e) {
      if (!applyFieldErrors(e, form.setError as never)) toast.error(errorMessage(e));
    }
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add global suppression rule</DialogTitle>
          <DialogDescription>This value will be blocked for every client.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate>
          <FieldGroup>
            <Field data-invalid={!!errors.value || undefined}>
              <FieldLabel htmlFor="gs-value">Value</FieldLabel>
              <Input
                id="gs-value"
                aria-invalid={!!errors.value || undefined}
                aria-describedby={errors.value ? "gs-value-err" : undefined}
                {...form.register("value", { required: "Enter a value.", maxLength: { value: 1000, message: "Use at most 1000 characters." } })}
              />
              {errors.value ? <FieldError id="gs-value-err">{errors.value.message}</FieldError> : null}
            </Field>
            <Field>
              <FieldLabel htmlFor="gs-type">Type</FieldLabel>
              <Controller
                control={form.control}
                name="entry_type"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="gs-type" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {["auto", ...ENTRY_TYPES].map((t) => (
                        <SelectItem key={t} value={t}>
                          {ENTRY_TYPE_LABELS[t]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="gs-reason">Reason</FieldLabel>
              <Controller
                control={form.control}
                name="reason"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="gs-reason" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SUPPRESSION_REASONS.map((r) => (
                        <SelectItem key={r} value={r}>
                          {humanize(r)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="gs-notes">Notes</FieldLabel>
              <Textarea id="gs-notes" rows={3} {...form.register("notes", { maxLength: { value: 2000, message: "Use at most 2000 characters." } })} />
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Spinner /> : null}
              Add rule
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
