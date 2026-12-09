"use client";

import { useRef, useState } from "react";
import { UploadIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, api, errorMessage } from "@/lib/api";
import type { BlocklistImport, BlocklistMapping, BlocklistSummary, BlocklistUploadResult } from "@/lib/forms/public-types";
import { CategorySelect, TYPE_LABELS, TypeSelect } from "./blocklist-shared";

type PreviewRow = { row_number: number; original_value: string; normalized_value: string | null; status: string; error: string | null };
type PreviewResult = { import: BlocklistImport; summary: BlocklistSummary; rows?: PreviewRow[] };

const IGNORE = "__ignore__";
const NONE = "__none__";
const COLUMN_TYPES = ["auto", "company_name", "domain", "website", "subdomain", "email", "linkedin_company", "linkedin_profile"];

function PreviewSummary({ summary, rows = [] }: { summary: BlocklistSummary; rows?: PreviewRow[] }) {
  const problems = rows.filter((r) => r.status !== "valid");
  const duplicates = summary.duplicate_in_file + summary.duplicate_existing;
  const items = [
    { label: "Ready to add", value: summary.valid, className: "text-success" },
    { label: "Invalid", value: summary.invalid, className: summary.invalid ? "text-destructive" : "" },
    { label: "Duplicates", value: duplicates, className: duplicates ? "text-warning" : "" },
  ];
  return (
    <div className="space-y-2">
      <dl className="grid grid-cols-3 gap-2">
        {items.map((i) => (
          <div key={i.label} className="rounded-lg border p-3">
            <dt className="text-xs text-muted-foreground">{i.label}</dt>
            <dd className={`text-lg font-medium ${i.className}`}>{i.value.toLocaleString()}</dd>
          </div>
        ))}
      </dl>
      <ul className="space-y-0.5 text-xs text-muted-foreground">
        {summary.invalid ? <li>Invalid rows could not be recognised as a company, domain, email or LinkedIn URL and will be skipped.</li> : null}
        {summary.duplicate_in_file ? <li>{summary.duplicate_in_file.toLocaleString()} repeated within this list will be added once.</li> : null}
        {summary.duplicate_existing ? <li>{summary.duplicate_existing.toLocaleString()} already on your blocklist will be skipped.</li> : null}
      </ul>
      {problems.length > 0 ? (
        <details className="rounded-lg border text-sm">
          <summary className="cursor-pointer px-3 py-2 text-muted-foreground">
            Show rows that will be skipped ({problems.length.toLocaleString()}
            {problems.length >= 200 ? "+" : ""})
          </summary>
          <ul className="max-h-60 divide-y overflow-auto border-t">
            {problems.map((r) => (
              <li key={`${r.row_number}-${r.original_value}`} className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-1.5">
                <span className="min-w-0 break-all">
                  <span className="text-muted-foreground">Row {r.row_number}: </span>
                  {r.original_value}
                </span>
                <span className={r.status === "invalid" ? "text-xs text-destructive" : "text-xs text-warning"}>
                  {r.error ?? r.status.replace(/_/g, " ")}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function useConfirmImport(formId: string, onDone: () => void) {
  const [pending, setPending] = useState(false);
  const confirm = async (importId: string) => {
    setPending(true);
    try {
      const res = await api.post<{ data: { import: BlocklistImport; summary: BlocklistSummary } }>(`/public/forms/${formId}/blocklist/confirm`, {
        import_id: importId,
      });
      const added = res.data.summary.imported || res.data.import.imported_rows || 0;
      toast.success(`${added.toLocaleString()} ${added === 1 ? "entry" : "entries"} added to your blocklist`);
      onDone();
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    } finally {
      setPending(false);
    }
  };
  return { confirm, pending };
}

/** Upload a CSV/XLSX → map columns → preview → confirm. */
export function BlocklistFileImport({ formId, categories, onDone }: { formId: string; categories: Record<string, string>; onDone: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<"choose" | "map" | "preview">("choose");
  const [busy, setBusy] = useState(false);
  const [upload, setUpload] = useState<BlocklistUploadResult | null>(null);
  const [columnTypes, setColumnTypes] = useState<Record<number, string>>({});
  const [categoryColumn, setCategoryColumn] = useState<number | null>(null);
  const [hasHeader, setHasHeader] = useState(true);
  const [defaultCategory, setDefaultCategory] = useState("other");
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reset = () => {
    setStep("choose");
    setUpload(null);
    setPreview(null);
    setError(null);
  };
  const { confirm, pending: confirming } = useConfirmImport(formId, () => {
    reset();
    onDone();
  });

  const onFile = async (file: File) => {
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!ext || !["csv", "xlsx", "txt"].includes(ext)) {
      setError("Upload a CSV or XLSX file.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await api.post<{ data: BlocklistUploadResult }>(`/public/forms/${formId}/blocklist/upload`, body);
      const mapping = res.data.suggested_mapping;
      setUpload(res.data);
      setColumnTypes(Object.fromEntries(mapping.columns.map((c) => [c.column, c.type])));
      setCategoryColumn(mapping.category_column ?? null);
      setHasHeader(mapping.has_header ?? true);
      setStep("map");
    } catch (e) {
      setError(e instanceof ApiError ? (e.field("file") ?? errorMessage(e)) : errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const runPreview = async () => {
    if (!upload) return;
    const columns = Object.entries(columnTypes)
      .filter(([, t]) => t && t !== IGNORE)
      .map(([c, t]) => ({ column: Number(c), type: t }));
    if (!columns.length) {
      setError("Choose at least one column that contains companies, domains, emails or LinkedIn URLs.");
      return;
    }
    const mapping: BlocklistMapping = { columns, category_column: categoryColumn, has_header: hasHeader };
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ data: PreviewResult }>(`/public/forms/${formId}/blocklist/preview`, {
        import_id: upload.import.id,
        mapping,
        default_category: defaultCategory,
      });
      setPreview(res.data);
      setStep("preview");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const sample = (upload?.sample_rows ?? upload?.sample ?? []).slice(0, 5);

  return (
    <div className="space-y-4 rounded-lg border p-3">
      <ol className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Import steps">
        {["Upload", "Map columns", "Review and confirm"].map((label, i) => {
          const current = ["choose", "map", "preview"].indexOf(step) === i;
          return (
            <li key={label} aria-current={current ? "step" : undefined} className={current ? "font-medium text-foreground" : undefined}>
              {i + 1}. {label}
            </li>
          );
        })}
      </ol>

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {step === "choose" ? (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">Upload a CSV or XLSX file. You will choose which columns to use next. Nothing is added until you confirm.</p>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,.xlsx,.txt"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void onFile(f);
            }}
          />
          <Button type="button" variant="outline" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? <Spinner /> : <UploadIcon aria-hidden />}
            {busy ? "Uploading…" : "Choose file"}
          </Button>
        </div>
      ) : null}

      {step === "map" && upload ? (
        <div className="space-y-4">
          <p className="text-sm">
            <span className="font-medium">{upload.import.original_filename ?? "Your file"}</span>
            {upload.import.total_rows ? <span className="text-muted-foreground"> · {upload.import.total_rows.toLocaleString()} rows</span> : null}
          </p>
          <div className="space-y-2">
            <p className="text-sm font-medium">What does each column contain?</p>
            <ul className="space-y-2">
              {upload.headers.map((h, i) => (
                <li key={i} className="grid items-center gap-1.5 sm:grid-cols-[1fr_14rem]">
                  <Label htmlFor={`bl-col-${i}`} className="font-normal">
                    {h || `Column ${i + 1}`}
                    {sample[0] && sample[0][i] !== undefined ? <span className="block truncate text-xs text-muted-foreground">e.g. {String(sample[0][i] ?? "")}</span> : null}
                  </Label>
                  <Select value={columnTypes[i] ?? IGNORE} onValueChange={(v) => setColumnTypes((c) => ({ ...c, [i]: v }))}>
                    <SelectTrigger id={`bl-col-${i}`} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={IGNORE}>Don&apos;t import</SelectItem>
                      {COLUMN_TYPES.map((t) => (
                        <SelectItem key={t} value={t}>
                          {TYPE_LABELS[t] ?? t}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </li>
              ))}
            </ul>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="bl-cat-col">Category column (optional)</Label>
              <Select value={categoryColumn === null ? NONE : String(categoryColumn)} onValueChange={(v) => setCategoryColumn(v === NONE ? null : Number(v))}>
                <SelectTrigger id="bl-cat-col" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>None: use the default category</SelectItem>
                  {upload.headers.map((h, i) => (
                    <SelectItem key={i} value={String(i)}>
                      {h || `Column ${i + 1}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <CategorySelect id="bl-default-cat" label="Default category" value={defaultCategory} onChange={setDefaultCategory} categories={categories} />
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="bl-has-header" checked={hasHeader} onCheckedChange={(c) => setHasHeader(c === true)} />
            <Label htmlFor="bl-has-header" className="font-normal">
              The first row contains column headings
            </Label>
          </div>
          {sample.length ? (
            <details className="text-sm">
              <summary className="cursor-pointer text-muted-foreground">Show sample rows</summary>
              <div className="mt-2 overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {upload.headers.map((h, i) => (
                        <TableHead key={i}>{h || `Column ${i + 1}`}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sample.map((row, r) => (
                      <TableRow key={r}>
                        {upload.headers.map((_, i) => (
                          <TableCell key={i} className="max-w-48 truncate">
                            {String((row as unknown[])[i] ?? "")}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </details>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={runPreview} disabled={busy}>
              {busy ? <Spinner /> : null}
              Check entries
            </Button>
            <Button type="button" variant="ghost" onClick={reset} disabled={busy}>
              Start over
            </Button>
          </div>
        </div>
      ) : null}

      {step === "preview" && preview ? (
        <div className="space-y-4">
          <PreviewSummary summary={preview.summary} rows={preview.rows} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={confirming || preview.summary.valid === 0} onClick={() => confirm(preview.import.id)}>
              {confirming ? <Spinner /> : null}
              Add {preview.summary.valid.toLocaleString()} {preview.summary.valid === 1 ? "entry" : "entries"}
            </Button>
            <Button type="button" variant="outline" disabled={confirming} onClick={() => setStep("map")}>
              Back to mapping
            </Button>
            <Button type="button" variant="ghost" disabled={confirming} onClick={reset}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Paste a list → preview → confirm. */
export function BlocklistPasteImport({
  formId,
  categories,
  types,
  onDone,
}: {
  formId: string;
  categories: Record<string, string>;
  types: string[];
  onDone: () => void;
}) {
  const [text, setText] = useState("");
  const [type, setType] = useState("auto");
  const [category, setCategory] = useState("other");
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { confirm, pending } = useConfirmImport(formId, () => {
    setText("");
    setPreview(null);
    onDone();
  });

  const runPreview = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ data: PreviewResult }>(`/public/forms/${formId}/blocklist/preview`, {
        text,
        mapping: { columns: [{ column: 0, type }] },
        default_category: category,
      });
      setPreview(res.data);
    } catch (e) {
      setError(e instanceof ApiError ? (e.field("text") ?? errorMessage(e)) : errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (preview) {
    return (
      <div className="space-y-4 rounded-lg border p-3">
        <PreviewSummary summary={preview.summary} rows={preview.rows} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={pending || preview.summary.valid === 0} onClick={() => confirm(preview.import.id)}>
            {pending ? <Spinner /> : null}
            Add {preview.summary.valid.toLocaleString()} {preview.summary.valid === 1 ? "entry" : "entries"}
          </Button>
          <Button type="button" variant="outline" disabled={pending} onClick={() => setPreview(null)}>
            Edit list
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="space-y-1.5">
        <Label htmlFor="bl-paste">Paste entries</Label>
        <Textarea
          id="bl-paste"
          rows={8}
          className="font-mono text-xs"
          placeholder={"acme.com\njane@example.com\nhttps://www.linkedin.com/company/example"}
          value={text}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? "bl-paste-error" : "bl-paste-help"}
          onChange={(e) => setText(e.target.value)}
        />
        <p id="bl-paste-help" className="text-xs text-muted-foreground">
          One per line, or separated by commas or tabs.
        </p>
        {error ? (
          <p id="bl-paste-error" className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <TypeSelect id="bl-paste-type" value={type} onChange={setType} types={types} label="These entries are" />
        <CategorySelect id="bl-paste-cat" value={category} onChange={setCategory} categories={categories} />
      </div>
      <Button type="button" onClick={runPreview} disabled={busy || !text.trim()}>
        {busy ? <Spinner /> : null}
        Check entries
      </Button>
    </div>
  );
}
