"use client";

import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Search, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Progress } from "@/components/ui/progress";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { api, errorMessage, type Paginated } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { humanize } from "@/lib/format";
import type { ClientSummary } from "@/lib/types";
import { FORMAT_LABELS, type ExportJob, type ExportOptions } from "./types";

export type ExportClient = { id: string; company_name: string };

function newKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function useExportOptions() {
  return useQuery({
    queryKey: ["exports", "options"],
    queryFn: async () => (await api.get<{ data: ExportOptions }>("/exports/options")).data,
    staleTime: 10 * 60_000,
  });
}

/**
 * Builds export jobs. The export API is per client (POST /clients/{id}/exports), so a multi-client export
 * creates one job per client. Each attempt carries an idempotency_key so retries never duplicate jobs.
 */
export function ExportBuilder({
  fixedClient,
  initialClients = [],
  onDone,
}: {
  /** When set, the builder is scoped to this client and the client picker is hidden. */
  fixedClient?: ExportClient;
  initialClients?: ExportClient[];
  onDone?: (jobs: ExportJob[]) => void;
}) {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const options = useExportOptions();
  const [clients, setClients] = useState<ExportClient[]>(fixedClient ? [fixedClient] : initialClients);
  const [mode, setMode] = useState<"preset" | "custom">("preset");
  const [department, setDepartment] = useState<string>("account_management");
  const [categories, setCategories] = useState<string[]>([]);
  const [format, setFormat] = useState("xlsx");
  const [includeNotes, setIncludeNotes] = useState(false);
  const [includeAttachments, setIncludeAttachments] = useState(false);
  const [externalOnly, setExternalOnly] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failures, setFailures] = useState<{ client: string; message: string }[]>([]);
  // One idempotency key per client per attempt; reset after a successful run.
  const keys = useRef<Record<string, string>>({});

  const allowedMap = useMemo(() => new Map((options.data?.categories ?? []).map((c) => [c.key, c])), [options.data]);
  const presetCategories = options.data?.departments.find((d) => d.key === department)?.categories ?? [];
  const effective = mode === "preset" ? presetCategories : categories;
  const effectiveAllowed = effective.filter((k) => allowedMap.get(k)?.allowed);
  const canAttach = can("files.view");

  const mutation = useMutation({
    mutationFn: async () => {
      setFailures([]);
      setProgress({ done: 0, total: clients.length });
      const created: ExportJob[] = [];
      const failed: { client: string; message: string }[] = [];
      for (const client of clients) {
        keys.current[client.id] ??= newKey();
        try {
          const res = await api.post<{ data: ExportJob }>(`/clients/${client.id}/exports`, {
            format,
            ...(mode === "preset" ? { department } : { categories }),
            include_internal_notes: includeNotes,
            include_attachments: format === "zip" && includeAttachments,
            external_case_studies_only: externalOnly,
            idempotency_key: keys.current[client.id],
          });
          created.push(res.data);
          delete keys.current[client.id];
        } catch (e) {
          failed.push({ client: client.company_name, message: errorMessage(e) });
        }
        setProgress((p) => (p ? { ...p, done: p.done + 1 } : p));
      }
      return { created, failed };
    },
    onSuccess: ({ created, failed }) => {
      setFailures(failed);
      queryClient.invalidateQueries({ queryKey: ["exports", "list"] });
      if (created.length) {
        const running = created.some((j) => j.status === "queued" || j.status === "processing");
        toast.success(
          created.length === 1
            ? running
              ? "Export queued. It will appear in the history when ready."
              : "Export generated. Download it from the history below."
            : `${created.length} exports created.`,
        );
        onDone?.(created);
      }
      if (failed.length) toast.error(`${failed.length} export${failed.length === 1 ? "" : "s"} could not be created.`);
    },
    onSettled: () => setProgress(null),
  });

  if (!can("exports.create")) {
    return (
      <Alert>
        <Lock />
        <AlertTitle>Exports are restricted</AlertTitle>
        <AlertDescription>You need the “Create exports” permission to generate exports.</AlertDescription>
      </Alert>
    );
  }
  if (options.isError) return <QueryError error={options.error} onRetry={() => options.refetch()} />;
  if (!options.data) return <SkeletonRows rows={4} />;

  const formats = options.data.formats;
  const disabledReason =
    clients.length === 0
      ? "Choose at least one client."
      : effective.length === 0
        ? "Choose at least one category."
        : effectiveAllowed.length === 0
          ? "You do not have permission to export any of the selected categories."
          : null;

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (!disabledReason) mutation.mutate();
      }}
    >
      <FieldGroup>
        {fixedClient ? null : <ClientPicker value={clients} onChange={setClients} />}

        <FieldSet>
          <FieldLegend variant="label">Contents</FieldLegend>
          <RadioGroup value={mode} onValueChange={(v) => setMode(v as "preset" | "custom")} className="flex flex-wrap gap-4">
            <div className="flex items-center gap-2">
              <RadioGroupItem id="mode-preset" value="preset" />
              <Label htmlFor="mode-preset" className="font-normal">
                Department preset
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <RadioGroupItem id="mode-custom" value="custom" />
              <Label htmlFor="mode-custom" className="font-normal">
                Custom categories
              </Label>
            </div>
          </RadioGroup>

          {mode === "preset" ? (
            <Field>
              <FieldLabel htmlFor="export-department">Department</FieldLabel>
              <Select value={department} onValueChange={setDepartment}>
                <SelectTrigger id="export-department" className="w-full sm:w-72">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {options.data.departments.map((d) => (
                    <SelectItem key={d.key} value={d.key}>
                      {humanize(d.key)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <ul className="flex flex-wrap gap-1.5 pt-1" aria-label="Included categories">
                {presetCategories.map((k) => {
                  const c = allowedMap.get(k);
                  return (
                    <li key={k}>
                      <Badge variant="outline" className={c?.allowed ? "" : "text-muted-foreground line-through"}>
                        {c?.label ?? humanize(k)}
                        {c?.allowed ? null : <span className="sr-only"> (no permission, will be skipped)</span>}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
              {presetCategories.some((k) => !allowedMap.get(k)?.allowed) ? (
                <FieldDescription>Struck-through categories are outside your permissions and will be skipped.</FieldDescription>
              ) : null}
            </Field>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {options.data.categories.map((c) => {
                const id = `cat-${c.key}`;
                return (
                  <div key={c.key} className="flex items-center gap-2">
                    <Checkbox
                      id={id}
                      disabled={!c.allowed}
                      checked={categories.includes(c.key)}
                      onCheckedChange={(v) => setCategories((prev) => (v ? [...prev, c.key] : prev.filter((x) => x !== c.key)))}
                    />
                    <Label htmlFor={id} className={c.allowed ? "font-normal" : "font-normal text-muted-foreground"}>
                      {c.label}
                      {c.allowed ? null : <span className="text-xs"> (no permission)</span>}
                    </Label>
                  </div>
                );
              })}
            </div>
          )}
        </FieldSet>

        <Field>
          <FieldLabel htmlFor="export-format">Format</FieldLabel>
          <Select value={format} onValueChange={setFormat}>
            <SelectTrigger id="export-format" className="w-full sm:w-72">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {formats.map((f) => (
                <SelectItem key={f} value={f}>
                  {FORMAT_LABELS[f] ?? f.toUpperCase()}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <FieldSet>
          <FieldLegend variant="label">Options</FieldLegend>
          <OptionCheckbox
            id="opt-notes"
            label="Include internal notes"
            checked={includeNotes}
            onChange={setIncludeNotes}
            disabled={!options.data.can_include_notes}
            hint={options.data.can_include_notes ? undefined : "Requires the “View internal notes” permission."}
          />
          <OptionCheckbox
            id="opt-attachments"
            label="Include attachments (ZIP only)"
            checked={format === "zip" && includeAttachments}
            onChange={setIncludeAttachments}
            disabled={format !== "zip" || !canAttach}
            hint={!canAttach ? "Requires the “Files” view permission." : format !== "zip" ? "Choose the ZIP format to bundle clean, non-archived files. ZIP exports with files run in the background." : undefined}
          />
          <OptionCheckbox
            id="opt-external"
            label="Only case studies approved for external use"
            checked={externalOnly}
            onChange={setExternalOnly}
            hint={mode === "preset" && department === "copywriting" ? "The copywriting preset always applies this filter." : undefined}
          />
        </FieldSet>
      </FieldGroup>

      <Alert>
        <ShieldCheck />
        <AlertTitle>Credentials are never exported</AlertTitle>
        <AlertDescription>
          Passwords, OAuth tokens, calendar credentials, access-link tokens and other secrets are always excluded. Permissions are checked again when the file is generated, and
          every download is logged.
        </AlertDescription>
      </Alert>

      {failures.length ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>Some exports failed</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {failures.map((f) => (
                <li key={f.client}>
                  {f.client}: {f.message}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      {progress && progress.total > 1 ? (
        <div className="space-y-1" aria-live="polite">
          <Progress value={(progress.done / progress.total) * 100} aria-label="Export progress" />
          <p className="text-xs text-muted-foreground">
            Creating exports… {progress.done} of {progress.total}
          </p>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={!!disabledReason || mutation.isPending}>
          {mutation.isPending ? <Spinner /> : null}
          {clients.length > 1 ? `Generate ${clients.length} exports` : "Generate export"}
        </Button>
        {disabledReason ? <p className="text-xs text-muted-foreground">{disabledReason}</p> : null}
      </div>
    </form>
  );
}

function OptionCheckbox({
  id,
  label,
  checked,
  onChange,
  disabled,
  hint,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <Field orientation="horizontal">
      <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={(v) => onChange(!!v)} aria-describedby={hint ? `${id}-hint` : undefined} />
      <div className="space-y-0.5">
        <FieldLabel htmlFor={id} className="font-normal">
          {label}
        </FieldLabel>
        {hint ? (
          <FieldDescription id={`${id}-hint`} className="text-xs">
            {hint}
          </FieldDescription>
        ) : null}
      </div>
    </Field>
  );
}

function ClientPicker({ value, onChange }: { value: ExportClient[]; onChange: (v: ExportClient[]) => void }) {
  const [search, setSearch] = useState("");
  const term = search.trim();
  const results = useQuery({
    queryKey: ["clients", { search: term, per_page: 8, picker: true }],
    queryFn: async () => (await api.get<Paginated<ClientSummary>>("/clients", { search: term, per_page: 8 })).data,
    enabled: term.length >= 2,
  });
  const selectedIds = new Set(value.map((c) => c.id));

  return (
    <Field>
      <FieldLabel htmlFor="export-client-search">Clients</FieldLabel>
      {value.length ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="Selected clients">
          {value.map((c) => (
            <li key={c.id}>
              <Badge variant="secondary" className="gap-1 pr-1">
                {c.company_name}
                <button
                  type="button"
                  className="inline-flex size-5 items-center justify-center rounded hover:bg-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  aria-label={`Remove ${c.company_name}`}
                  onClick={() => onChange(value.filter((x) => x.id !== c.id))}
                >
                  <X className="size-3" />
                </button>
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          id="export-client-search"
          className="pl-8"
          placeholder="Search clients by name (min. 2 characters)"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          autoComplete="off"
        />
      </div>
      {term.length >= 2 ? (
        <div className="rounded-md border">
          {results.isLoading ? (
            <p className="p-3 text-sm text-muted-foreground">Searching…</p>
          ) : results.isError ? (
            <p className="p-3 text-sm text-destructive">{errorMessage(results.error)}</p>
          ) : (results.data ?? []).length === 0 ? (
            <p className="p-3 text-sm text-muted-foreground">No clients match “{term}”.</p>
          ) : (
            <ul className="max-h-56 divide-y overflow-auto">
              {results.data!.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    disabled={selectedIds.has(c.id)}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-secondary focus-visible:bg-secondary focus-visible:outline-none disabled:opacity-50"
                    onClick={() => {
                      onChange([...value, { id: c.id, company_name: c.company_name }]);
                      setSearch("");
                    }}
                  >
                    <span className="truncate">{c.company_name}</span>
                    <span className="text-xs text-muted-foreground">{selectedIds.has(c.id) ? "Added" : c.reference}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
      <FieldDescription>Each client gets its own export file.</FieldDescription>
    </Field>
  );
}
