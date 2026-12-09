"use client";

import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, Upload } from "lucide-react";
import { StatusBadge } from "@/components/app/status-badge";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { api, errorMessage, type Paginated } from "@/lib/api";
import { humanize } from "@/lib/format";
import { ENTRY_TYPE_LABELS, type BlocklistImport, type ImportRow, type ImportSummary, type Mapping, type UploadResult } from "./types";

const IGNORE = "__ignore__";
const NONE = "__none__";
const COLUMN_TYPES = ["auto", "company_name", "domain", "website", "subdomain", "email", "linkedin_company", "linkedin_profile"];

type Step = "source" | "mapping" | "preview";

/** Upload or paste → map columns → preview with row errors → confirm. */
export function ImportWizard({ clientId, open, onOpenChange, categories }: { clientId: string; open: boolean; onOpenChange: (o: boolean) => void; categories: Record<string, string> }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        {open ? <WizardBody clientId={clientId} categories={categories} onClose={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function WizardBody({ clientId, categories, onClose }: { clientId: string; categories: Record<string, string>; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>("source");
  const [method, setMethod] = useState<"file" | "paste">("file");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [upload, setUpload] = useState<UploadResult | null>(null);
  const [mapping, setMapping] = useState<Mapping>({ columns: [{ column: 0, type: "auto" }], category_column: null, has_header: true });
  const [defaultCategory, setDefaultCategory] = useState("other");
  const [preserveSubdomains, setPreserveSubdomains] = useState(false);
  const [importId, setImportId] = useState<string | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const base = `/clients/${clientId}/blocklist/imports`;

  const doUpload = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api.post<{ data: UploadResult }>(`${base}/upload`, fd);
      setUpload(res.data);
      setImportId(res.data.import.id);
      setMapping({ ...res.data.suggested_mapping, has_header: res.data.suggested_mapping.has_header ?? true });
      setStep("mapping");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const doPreview = async () => {
    setBusy(true);
    try {
      const body: Record<string, unknown> = { mapping, default_category: defaultCategory, preserve_subdomains: preserveSubdomains };
      if (importId) body.import_id = importId;
      else body.text = text;
      const res = await api.post<{ data: { import: BlocklistImport; summary: ImportSummary } }>(`${base}/preview`, body);
      setImportId(res.data.import.id);
      setSummary(res.data.summary);
      await queryClient.invalidateQueries({ queryKey: ["client", clientId, "blocklist", "import-rows", res.data.import.id] });
      setStep("preview");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const doConfirm = async () => {
    if (!importId) return;
    setBusy(true);
    try {
      const res = await api.post<{ data: { summary: ImportSummary } }>(`${base}/confirm`, { import_id: importId });
      toast.success(`${res.data.summary.imported.toLocaleString()} entries imported.`);
      await queryClient.invalidateQueries({ queryKey: ["client", clientId, "blocklist"] });
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const typeFor = (col: number) => mapping.columns.find((c) => c.column === col)?.type ?? IGNORE;
  const setTypeFor = (col: number, type: string) => {
    const rest = mapping.columns.filter((c) => c.column !== col);
    setMapping({ ...mapping, columns: type === IGNORE ? rest : [...rest, { column: col, type }].sort((a, b) => a.column - b.column) });
  };
  const headers = upload?.headers ?? [];

  return (
    <>
      <DialogHeader>
        <DialogTitle>Import blocklist entries</DialogTitle>
        <DialogDescription>
          Step {step === "source" ? 1 : step === "mapping" ? 2 : 3} of 3: {step === "source" ? "choose the data" : step === "mapping" ? "map columns" : "review and confirm"}
        </DialogDescription>
      </DialogHeader>

      {step === "source" ? (
        <div className="space-y-4">
          <Tabs value={method} onValueChange={(v) => setMethod(v as "file" | "paste")}>
            <TabsList>
              <TabsTrigger value="file">Upload file</TabsTrigger>
              <TabsTrigger value="paste">Paste values</TabsTrigger>
            </TabsList>
          </Tabs>
          {method === "file" ? (
            <Field>
              <FieldLabel htmlFor="bl-import-file">CSV, XLSX or TXT file</FieldLabel>
              <Input id="bl-import-file" type="file" accept=".csv,.xlsx,.txt" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              <FieldDescription>Files are virus-scanned and stored privately. Large files may take a moment.</FieldDescription>
            </Field>
          ) : (
            <Field>
              <FieldLabel htmlFor="bl-import-text">One value per line</FieldLabel>
              <Textarea id="bl-import-text" rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={"acme.com\njane@example.com\nGlobex Corporation"} />
              <FieldDescription>Up to 20,000 entries at a time.</FieldDescription>
            </Field>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            {method === "file" ? (
              <Button onClick={doUpload} disabled={!file || busy}>
                {busy ? <Spinner /> : <Upload aria-hidden />}
                Upload and continue
              </Button>
            ) : (
              <Button
                onClick={() => {
                  setImportId(null);
                  setUpload(null);
                  setMapping({ columns: [{ column: 0, type: "auto" }], category_column: null, has_header: false });
                  setStep("mapping");
                }}
                disabled={!text.trim()}
              >
                Continue
              </Button>
            )}
          </DialogFooter>
        </div>
      ) : null}

      {step === "mapping" ? (
        <div className="space-y-5">
          {upload ? (
            <>
              <div className="space-y-2">
                <h3 className="text-sm font-medium">Columns</h3>
                <p className="text-sm text-muted-foreground">Choose what each column contains. Ignored columns are not imported.</p>
                <div className="overflow-x-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Column</TableHead>
                        <TableHead>Sample</TableHead>
                        <TableHead>Import as</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {headers.map((h, i) => (
                        <TableRow key={i}>
                          <TableCell className="font-medium">{h || `Column ${i + 1}`}</TableCell>
                          <TableCell className="max-w-48 truncate text-muted-foreground">
                            {(upload.sample_rows ?? [])
                              .slice(0, 3)
                              .map((r) => r[i])
                              .filter(Boolean)
                              .join(", ") || "—"}
                          </TableCell>
                          <TableCell>
                            <Select value={typeFor(i)} onValueChange={(v) => setTypeFor(i, v)}>
                              <SelectTrigger size="sm" className="w-52" aria-label={`Import ${h || `column ${i + 1}`} as`}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={IGNORE}>Ignore</SelectItem>
                                {COLUMN_TYPES.map((t) => (
                                  <SelectItem key={t} value={t}>
                                    {ENTRY_TYPE_LABELS[t]}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="bl-cat-col">Category column (optional)</FieldLabel>
                  <Select value={mapping.category_column === null ? NONE : String(mapping.category_column)} onValueChange={(v) => setMapping({ ...mapping, category_column: v === NONE ? null : Number(v) })}>
                    <SelectTrigger id="bl-cat-col" className="w-full sm:w-72">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>None, use the default category</SelectItem>
                      {headers.map((h, i) => (
                        <SelectItem key={i} value={String(i)}>
                          {h || `Column ${i + 1}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field orientation="horizontal">
                  <Switch id="bl-has-header" checked={mapping.has_header} onCheckedChange={(v) => setMapping({ ...mapping, has_header: v })} />
                  <FieldLabel htmlFor="bl-has-header" className="font-normal">
                    First row is a header
                  </FieldLabel>
                </Field>
              </FieldGroup>
            </>
          ) : (
            <Field>
              <FieldLabel htmlFor="bl-paste-type">Treat pasted values as</FieldLabel>
              <Select value={mapping.columns[0]?.type ?? "auto"} onValueChange={(v) => setMapping({ ...mapping, columns: [{ column: 0, type: v }] })}>
                <SelectTrigger id="bl-paste-type" className="w-full sm:w-72">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COLUMN_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {ENTRY_TYPE_LABELS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="bl-default-cat">Default category</FieldLabel>
              <Select value={defaultCategory} onValueChange={setDefaultCategory}>
                <SelectTrigger id="bl-default-cat" className="w-full sm:w-72">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(categories).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field orientation="horizontal">
              <Switch id="bl-preserve" checked={preserveSubdomains} onCheckedChange={setPreserveSubdomains} />
              <FieldLabel htmlFor="bl-preserve" className="font-normal">
                Keep subdomains (do not reduce to the root domain)
              </FieldLabel>
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStep("source")} disabled={busy}>
              Back
            </Button>
            <Button onClick={doPreview} disabled={busy || (!!upload && mapping.columns.length === 0)}>
              {busy ? <Spinner /> : null}
              Preview import
            </Button>
          </DialogFooter>
        </div>
      ) : null}

      {step === "preview" && importId && summary ? (
        <div className="space-y-4">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Valid" value={summary.valid} />
            <Stat label="Invalid" value={summary.invalid} />
            <Stat label="Duplicate in file" value={summary.duplicate_in_file} />
            <Stat label="Already on list" value={summary.duplicate_existing} />
          </dl>
          <ImportRowsTable clientId={clientId} importId={importId} />
          <DialogFooter className="gap-2 sm:justify-between">
            {summary.invalid + summary.duplicate_in_file + summary.duplicate_existing > 0 ? (
              <Button variant="outline" asChild>
                <a href={`/api/v1/clients/${clientId}/blocklist/imports/${importId}/invalid`} download>
                  <Download aria-hidden />
                  Download invalid rows
                </a>
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setStep("mapping")} disabled={busy}>
                Back to mapping
              </Button>
              <Button onClick={doConfirm} disabled={busy || summary.valid === 0}>
                {busy ? <Spinner /> : null}
                Import {summary.valid.toLocaleString()} entries
              </Button>
            </div>
          </DialogFooter>
        </div>
      ) : null}
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-medium tabular-nums">{value.toLocaleString()}</dd>
    </div>
  );
}

const ROW_FILTERS: Record<string, string[] | undefined> = {
  all: undefined,
  valid: ["valid"],
  invalid: ["invalid"],
  duplicates: ["duplicate_in_file", "duplicate_existing"],
};

export function ImportRowsTable({ clientId, importId }: { clientId: string; importId: string }) {
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["client", clientId, "blocklist", "import-rows", importId, filter, page],
    queryFn: () => api.get<Paginated<ImportRow>>(`/clients/${clientId}/blocklist/imports/${importId}/rows`, { page, per_page: 25, status: ROW_FILTERS[filter] }),
    placeholderData: keepPreviousData,
  });
  const rows = query.data?.data ?? [];
  return (
    <div className="space-y-2">
      <Tabs
        value={filter}
        onValueChange={(v) => {
          setFilter(v);
          setPage(1);
        }}
      >
        <TabsList>
          <TabsTrigger value="all">All rows</TabsTrigger>
          <TabsTrigger value="valid">Valid</TabsTrigger>
          <TabsTrigger value="invalid">Invalid</TabsTrigger>
          <TabsTrigger value="duplicates">Duplicates</TabsTrigger>
        </TabsList>
      </Tabs>
      {query.isLoading ? (
        <SkeletonRows rows={4} />
      ) : query.error ? (
        <QueryError error={query.error} onRetry={() => query.refetch()} />
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No rows in this view.</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-14">Row</TableHead>
                <TableHead>Value</TableHead>
                <TableHead>Normalized</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Error</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="tabular-nums">{r.row_number}</TableCell>
                  <TableCell className="max-w-40 truncate">{r.original_value ?? "—"}</TableCell>
                  <TableCell className="max-w-40 truncate">{r.normalized_value ?? "—"}</TableCell>
                  <TableCell>{r.entry_type ? (ENTRY_TYPE_LABELS[r.entry_type] ?? humanize(r.entry_type)) : "—"}</TableCell>
                  <TableCell>
                    <StatusBadge status={r.status} tone={r.status === "valid" || r.status === "imported" ? "success" : r.status === "invalid" ? "error" : "warning"} />
                  </TableCell>
                  <TableCell className="text-destructive">{r.error ?? ""}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {query.data && query.data.meta.last_page > 1 ? (
        <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
          <span>
            Page {query.data.meta.current_page} of {query.data.meta.last_page}
          </span>
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <Button size="sm" variant="outline" disabled={page >= query.data.meta.last_page} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      ) : null}
    </div>
  );
}
