"use client";

import Link from "next/link";
import { useState } from "react";
import { Download, FileWarning, Paperclip } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { StatusBadge } from "@/components/app/status-badge";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatBytes, formatDate, humanize } from "@/lib/format";
import { isEmptyValue, passes } from "@/lib/forms/conditions";
import type { Answers, FileSummary, FormField } from "@/lib/types";
import type { ScenarioTemplate } from "@/components/clients/types";

/** Shared context for rendering answers (files, templates and sibling answers for references/conditions). */
export type AnswerContext = {
  clientId: string;
  answers: Answers;
  files: Record<string, FileSummary>;
  scenarioTemplates: ScenarioTemplate[];
};

export function NotAnswered() {
  return <span className="text-sm text-muted-foreground italic">Not answered</span>;
}

function optionLabel(field: FormField, value: unknown): string {
  const v = String(value);
  return field.options?.find((o) => String(o.value) === v)?.label ?? v;
}

function asText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

function Plain({ children }: { children: React.ReactNode }) {
  return <p className="text-sm break-words whitespace-pre-wrap text-foreground">{children}</p>;
}

/** Download a client file through the short-lived signed URL endpoint. */
export function FileChip({ fileId, file, clientId }: { fileId: string; file?: FileSummary; clientId: string }) {
  const { canAny } = useAuth();
  const [pending, setPending] = useState(false);
  const canView = canAny("files.view", "files.manage");
  const quarantined = file?.status === "quarantined";
  const name = file?.name ?? `File ${fileId.slice(-6)}`;

  const download = async () => {
    setPending(true);
    try {
      const res = await api.get<{ data: { url: string } }>(`/clients/${clientId}/files/${fileId}/url`);
      window.open(res.data.url, "_blank", "noopener,noreferrer");
    } catch (e) {
      toast.error(e instanceof ApiError && e.status === 423 ? "This file is quarantined and cannot be downloaded." : errorMessage(e));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border bg-background px-2.5 py-1.5 text-sm">
      {quarantined ? <FileWarning className="size-4 text-destructive" aria-hidden /> : <Paperclip className="size-4 text-muted-foreground" aria-hidden />}
      <span className="min-w-0 break-all">{name}</span>
      {file ? <span className="text-xs text-muted-foreground">{formatBytes(file.size)}</span> : null}
      {file && file.status !== "clean" ? <StatusBadge status={file.status} /> : null}
      {quarantined ? (
        <span className="text-xs text-destructive">Download blocked</span>
      ) : canView ? (
        <Button type="button" size="xs" variant="ghost" onClick={download} disabled={pending} aria-label={`Download ${name}`}>
          {pending ? <Spinner /> : <Download aria-hidden />}
          Download
        </Button>
      ) : (
        <span className="text-xs text-muted-foreground">Needs file access to download</span>
      )}
    </div>
  );
}

function ItemCard({ title, children, muted }: { title: React.ReactNode; children: React.ReactNode; muted?: boolean }) {
  return (
    <div className={`rounded-lg border p-3 ${muted ? "opacity-60" : ""}`}>
      <div className="mb-2 text-xs font-medium text-muted-foreground">{title}</div>
      <div className="space-y-3">{children}</div>
    </div>
  );
}

function KeyValues({ item, skip = [] }: { item: Record<string, unknown>; skip?: string[] }) {
  const entries = Object.entries(item).filter(([k]) => k !== "_id" && !skip.includes(k));
  if (!entries.length) return <NotAnswered />;
  return (
    <dl className="grid gap-2 sm:grid-cols-[minmax(0,12rem)_1fr]">
      {entries.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-xs text-muted-foreground">{humanize(k)}</dt>
          <dd className="text-sm break-words whitespace-pre-wrap">
            {isEmptyValue(v) ? <NotAnswered /> : typeof v === "boolean" ? (v ? "Yes" : "No") : asText(v)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const SCENARIO_FIELDS: [string, string][] = [
  ["example_message", "Example message"],
  ["handling_method", "Handling method"],
  ["approved_response", "Approved response"],
  ["instructions", "Instructions"],
  ["escalation_contact", "Escalation contact"],
  ["follow_up_timing", "Follow-up timing"],
];

/** Read-only rendering of one answer for any schema field type. */
export function AnswerValue({ field, value, ctx }: { field: FormField; value: unknown; ctx: AnswerContext }) {
  const type = field.type;

  if (type === "integration") {
    return (
      <p className="text-sm text-muted-foreground">
        Calendar connections are managed in the{" "}
        <Link className="underline underline-offset-4 hover:text-foreground" href={`/admin/clients/${ctx.clientId}/calendars`}>
          Calendars tab
        </Link>
        .
      </p>
    );
  }
  if (type === "blocklist") {
    return (
      <p className="text-sm text-muted-foreground">
        Blocklist entries are managed in the{" "}
        <Link className="underline underline-offset-4 hover:text-foreground" href={`/admin/clients/${ctx.clientId}/blocklists`}>
          Blocklists tab
        </Link>
        .
      </p>
    );
  }
  if (type === "heading" || type === "info") return null;

  if (type === "toggle" || type === "consent") {
    if (value === null || value === undefined) return <NotAnswered />;
    const yes = value === true || value === 1 || value === "1" || value === "true";
    return <Plain>{type === "consent" ? (yes ? "Confirmed" : "Not confirmed") : yes ? "Yes" : "No"}</Plain>;
  }

  if (isEmptyValue(value)) return <NotAnswered />;

  switch (type) {
    case "short_text":
    case "long_text":
    case "rich_text":
    case "paste":
    case "phone":
    case "number":
    case "time":
    case "timezone":
      return <Plain>{asText(value)}</Plain>;
    case "email":
      return <Plain>{asText(value)}</Plain>;
    case "url": {
      const s = asText(value);
      const safe = /^https?:\/\//i.test(s);
      return safe ? (
        <a href={s} target="_blank" rel="noopener noreferrer nofollow" className="text-sm break-all underline underline-offset-4">
          {s}
        </a>
      ) : (
        <Plain>{s}</Plain>
      );
    }
    case "date":
      return <Plain>{formatDate(asText(value))}</Plain>;
    case "country":
      return <Plain>{Array.isArray(value) ? value.map((v) => String(v).toUpperCase()).join(", ") : asText(value).toUpperCase()}</Plain>;
    case "currency": {
      const v = value as { amount?: unknown; currency?: unknown };
      const currency = asText(v.currency) || asText(field.settings?.currency) || "";
      return <Plain>{[currency, asText(v.amount)].filter(Boolean).join(" ")}</Plain>;
    }
    case "numeric_range": {
      const v = value as { min?: unknown; max?: unknown };
      return <Plain>{`${isEmptyValue(v.min) ? "—" : asText(v.min)} to ${isEmptyValue(v.max) ? "—" : asText(v.max)}`}</Plain>;
    }
    case "select":
    case "radio":
      return <Plain>{optionLabel(field, value)}</Plain>;
    case "yes_no":
      return <Plain>{{ yes: "Yes", no: "No", unsure: "Unsure" }[asText(value)] ?? asText(value)}</Plain>;
    case "multi_select":
    case "checkboxes":
    case "tags": {
      const list = Array.isArray(value) ? value : [value];
      return (
        <ul className="flex flex-wrap gap-1.5" aria-label={field.label}>
          {list.map((v, i) => (
            <li key={i}>
              <Badge variant="outline" className="font-normal">
                {type === "tags" ? asText(v) : optionLabel(field, v)}
              </Badge>
            </li>
          ))}
        </ul>
      );
    }
    case "file":
    case "image":
    case "csv_upload":
    case "files": {
      const ids = (Array.isArray(value) ? value : [value]).filter((v): v is string => typeof v === "string");
      if (!ids.length) return <NotAnswered />;
      return (
        <div className="flex flex-col gap-2">
          {ids.map((id) => (
            <FileChip key={id} fileId={id} file={ctx.files[id]} clientId={ctx.clientId} />
          ))}
        </div>
      );
    }
    case "reference": {
      const group = asText(field.settings?.source_group);
      const labelKey = asText(field.settings?.source_label_key) || "name";
      const items = (Array.isArray(ctx.answers[group]) ? ctx.answers[group] : []) as Record<string, unknown>[];
      const ids = Array.isArray(value) ? value : [value];
      return (
        <ul className="flex flex-wrap gap-1.5" aria-label={field.label}>
          {ids.map((id, i) => {
            const item = items.find((it) => it && it._id === id);
            return (
              <li key={i}>
                <Badge variant="outline" className="font-normal">
                  {item ? asText(item[labelKey]) || "Untitled item" : "Removed item"}
                </Badge>
              </li>
            );
          })}
        </ul>
      );
    }
    case "repeatable_group": {
      const items = (Array.isArray(value) ? value : []) as Record<string, unknown>[];
      const itemLabel = asText(field.settings?.item_label) || "Item";
      return (
        <div className="space-y-3">
          {items.map((item, i) => {
            const context = { ...ctx.answers, ...item };
            return (
              <ItemCard key={asText(item?._id) || i} title={`${itemLabel} ${i + 1}`}>
                {field.fields && field.fields.length ? (
                  field.fields
                    .filter((c) => !c.archived && c.type !== "heading" && c.type !== "info")
                    .map((child) => {
                      const hidden = !passes(child.conditions, context);
                      return (
                        <div key={child.uid || child.key} className={hidden ? "opacity-60" : undefined}>
                          <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            {child.label}
                            {hidden ? <span>(hidden by conditions)</span> : null}
                          </div>
                          <AnswerValue field={child} value={item?.[child.key]} ctx={{ ...ctx, answers: context }} />
                        </div>
                      );
                    })
                ) : (
                  <KeyValues item={item ?? {}} />
                )}
              </ItemCard>
            );
          })}
        </div>
      );
    }
    case "qa_group": {
      const items = (Array.isArray(value) ? value : []) as Record<string, unknown>[];
      return (
        <div className="space-y-3">
          {items.map((item, i) => (
            <ItemCard key={asText(item?._id) || i} title={asText(item?.question) || `Entry ${i + 1}`}>
              {field.fields && field.fields.length ? (
                field.fields.map((child) => (
                  <div key={child.uid || child.key}>
                    <div className="mb-1 text-xs text-muted-foreground">{child.label}</div>
                    <AnswerValue field={child} value={item?.[child.key]} ctx={ctx} />
                  </div>
                ))
              ) : (
                <KeyValues item={item ?? {}} skip={item?.question ? ["question"] : []} />
              )}
            </ItemCard>
          ))}
        </div>
      );
    }
    case "scenario_set": {
      const items = (Array.isArray(value) ? value : []) as Record<string, unknown>[];
      return (
        <div className="space-y-3">
          {items.map((item, i) => {
            const template = ctx.scenarioTemplates.find((t) => t.key === item?.template_key);
            const enabled = item?.enabled !== false;
            return (
              <ItemCard
                key={asText(item?._id) || i}
                muted={!enabled}
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-foreground">{asText(item?.title) || template?.title || `Scenario ${i + 1}`}</span>
                    <StatusBadge status={enabled ? "active" : "inactive"} label={enabled ? "Enabled" : "Disabled"} />
                    {template ? null : <Badge variant="outline" className="font-normal">Custom</Badge>}
                  </span>
                }
              >
                <dl className="grid gap-2 sm:grid-cols-[minmax(0,12rem)_1fr]">
                  {SCENARIO_FIELDS.map(([k, label]) => (
                    <div key={k} className="contents">
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd className="text-sm break-words whitespace-pre-wrap">
                        {isEmptyValue(item?.[k]) ? <NotAnswered /> : k === "handling_method" ? humanize(asText(item?.[k])) : asText(item?.[k])}
                      </dd>
                    </div>
                  ))}
                </dl>
              </ItemCard>
            );
          })}
        </div>
      );
    }
    default:
      if (typeof value === "object") {
        return Array.isArray(value) ? <Plain>{value.map(asText).join(", ")}</Plain> : <KeyValues item={value as Record<string, unknown>} />;
      }
      return <Plain>{asText(value)}</Plain>;
  }
}

/** Generic rendering when the schema field is unknown (e.g. removed from the template). */
export function RawValue({ value }: { value: unknown }) {
  if (isEmptyValue(value)) return <NotAnswered />;
  if (typeof value === "object" && value !== null && !Array.isArray(value)) return <KeyValues item={value as Record<string, unknown>} />;
  if (Array.isArray(value) && value.every((v) => typeof v !== "object")) return <Plain>{value.map(asText).join(", ")}</Plain>;
  return <Plain>{asText(value)}</Plain>;
}
