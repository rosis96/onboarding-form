"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, FileSearch } from "lucide-react";
import { StatusBadge } from "@/components/app/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { CheckJob } from "./types";

const MAP_KEYS = [
  ["email", "Email column"],
  ["domain", "Website / domain column"],
  ["company", "Company name column"],
  ["linkedin", "LinkedIn column"],
] as const;

/** Upload a lead list and check every row against this client's blocklist and the global suppression list. */
export function LeadCheck({ clientId }: { clientId: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [showMapping, setShowMapping] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const job = useQuery({
    queryKey: ["client", clientId, "blocklist", "check", jobId],
    enabled: !!jobId,
    queryFn: () => api.get<{ data: CheckJob }>(`/clients/${clientId}/blocklist/check/${jobId}`).then((r) => r.data),
    refetchInterval: (q) => (q.state.data && ["queued", "processing"].includes(q.state.data.status) ? 2000 : false),
  });

  const submit = async () => {
    if (!file) return;
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      Object.entries(mapping).forEach(([k, v]) => {
        const n = Number(v);
        if (v.trim() && Number.isInteger(n) && n >= 1) fd.append(`mapping[${k}]`, String(n - 1));
      });
      const res = await api.post<{ data: CheckJob }>(`/clients/${clientId}/blocklist/check`, fd);
      setJobId(res.data.id);
      toast.success(res.data.status === "completed" ? "Lead list checked." : "Check started. This page updates automatically.");
    } catch (e) {
      const msg = errorMessage(e);
      toast.error(msg);
      if (/column mapping/i.test(msg)) setShowMapping(true);
    } finally {
      setSubmitting(false);
    }
  };

  const download = async () => {
    if (!jobId) return;
    setDownloading(true);
    try {
      // Signed URLs expire after a few minutes, so fetch a fresh one at click time.
      const res = await api.get<{ data: CheckJob }>(`/clients/${clientId}/blocklist/check/${jobId}`);
      if (res.data.result_url) window.location.assign(res.data.result_url);
      else toast.error("The result file is not available.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDownloading(false);
    }
  };

  const data = job.data;
  const running = !!data && ["queued", "processing"].includes(data.status);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base font-medium">Check a lead list</CardTitle>
        <CardDescription>
          Upload a CSV or XLSX lead list. Each row is matched against this client&apos;s blocklist and the global suppression list, and you get the same file back with
          &quot;blocked&quot; and &quot;reason&quot; columns.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="lead-file">Lead list file</FieldLabel>
            <Input id="lead-file" type="file" accept=".csv,.xlsx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <FieldDescription>Columns are detected from the header row. Set them manually if detection fails.</FieldDescription>
          </Field>
        </FieldGroup>
        <Button type="button" variant="link" className="h-auto px-0" onClick={() => setShowMapping((s) => !s)} aria-expanded={showMapping}>
          {showMapping ? "Hide column mapping" : "Set columns manually"}
        </Button>
        {showMapping ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {MAP_KEYS.map(([key, label]) => (
              <Field key={key}>
                <FieldLabel htmlFor={`lead-map-${key}`}>{label} (number, 1 = first)</FieldLabel>
                <Input id={`lead-map-${key}`} type="number" min={1} inputMode="numeric" value={mapping[key] ?? ""} onChange={(e) => setMapping({ ...mapping, [key]: e.target.value })} />
              </Field>
            ))}
          </div>
        ) : null}
        <Button onClick={submit} disabled={!file || submitting || running}>
          {submitting ? <Spinner /> : <FileSearch aria-hidden />}
          Check list
        </Button>

        {jobId && job.isLoading ? <p className="text-sm text-muted-foreground">Loading status…</p> : null}
        {job.error ? <p className="text-sm text-destructive">{errorMessage(job.error)}</p> : null}
        {data ? (
          <div className="space-y-3 rounded-md border p-4" aria-live="polite">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={data.status} />
              {running ? <Spinner /> : null}
              {data.completed_at ? <span className="text-xs text-muted-foreground">Completed {formatDateTime(data.completed_at)}</span> : null}
            </div>
            {data.status === "failed" ? (
              <Alert variant="destructive">
                <AlertTitle>Check failed</AlertTitle>
                <AlertDescription>{data.error}</AlertDescription>
              </Alert>
            ) : null}
            {data.status === "completed" ? (
              <>
                <dl className="grid grid-cols-3 gap-3">
                  <div>
                    <dt className="text-xs text-muted-foreground">Rows</dt>
                    <dd className="text-lg font-medium tabular-nums">{data.total_rows.toLocaleString()}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Blocked</dt>
                    <dd className="text-lg font-medium text-destructive tabular-nums">{data.matched_rows.toLocaleString()}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Clear</dt>
                    <dd className="text-lg font-medium text-success tabular-nums">{data.unmatched_rows.toLocaleString()}</dd>
                  </div>
                </dl>
                {data.summary?.by_reason && Object.keys(data.summary.by_reason).length ? (
                  <div>
                    <p className="mb-1 text-sm font-medium">Top match reasons</p>
                    <ul className="space-y-0.5 text-sm text-muted-foreground">
                      {Object.entries(data.summary.by_reason)
                        .slice(0, 10)
                        .map(([reason, n]) => (
                          <li key={reason}>
                            {reason}: <span className="tabular-nums">{n}</span>
                          </li>
                        ))}
                    </ul>
                  </div>
                ) : null}
                <Button variant="outline" onClick={download} disabled={downloading || !data.result_file_id}>
                  {downloading ? <Spinner /> : <Download aria-hidden />}
                  Download result
                </Button>
              </>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
