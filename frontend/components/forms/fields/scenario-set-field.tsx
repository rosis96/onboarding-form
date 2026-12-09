"use client";

import { useState } from "react";
import { ChevronDownIcon, PlusIcon, ShieldCheckIcon, Trash2Icon } from "lucide-react";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { HANDLING_METHODS } from "@/lib/forms/locale-data";
import type { ScenarioTemplate } from "@/lib/forms/public-types";
import { ulid } from "@/lib/forms/schema-utils";
import { cn } from "@/lib/utils";
import { useFormRuntime } from "../runtime";
import { referenceOptions } from "./misc-fields";
import { str, type FieldProps } from "./types";

export type Scenario = {
  _id: string;
  template_key: string | null;
  title: string;
  example_message: string | null;
  handling_method: string | null;
  approved_response?: string | null;
  instructions?: string | null;
  escalation_contact?: string | null;
  follow_up_timing?: string | null;
  enabled: boolean;
  service?: string | null;
  icp?: string | null;
};

export function scenarioTemplatesFor(templates: ScenarioTemplate[], source: string): ScenarioTemplate[] {
  const list = templates.filter((t) => t.kind === source);
  return [...list.filter((t) => t.is_essential), ...list.filter((t) => !t.is_essential)];
}

/**
 * Scenario playbook: one row per active template of `settings.source` (reply | meeting), essential first,
 * plus custom scenarios the client adds. Values are arrays of Scenario objects.
 */
export function ScenarioSetField(p: FieldProps) {
  const { scenarioTemplates, adapter } = useFormRuntime();
  const source = (p.field.settings?.source as string | undefined) ?? "reply";
  const templates = scenarioTemplatesFor(scenarioTemplates, source);
  const items: Scenario[] = Array.isArray(p.value) ? (p.value as Scenario[]).filter((i) => i && typeof i === "object" && i._id) : [];
  const essential = templates.filter((t) => t.is_essential);
  const others = templates.filter((t) => !t.is_essential);
  const customs = items.filter((i) => !i.template_key || !templates.some((t) => t.key === i.template_key));
  const [moreOpen, setMoreOpen] = useState(() => others.some((t) => items.some((i) => i.template_key === t.key && i.enabled)));
  const addLabel = (p.field.settings?.add_label as string | undefined) ?? "Add a custom scenario";

  const emit = (next: Scenario[]) => p.onChange(next.length ? next : null);
  const upsert = (s: Scenario) => emit(items.some((i) => i._id === s._id) ? items.map((i) => (i._id === s._id ? s : i)) : [...items, s]);
  const remove = (id: string) => emit(items.filter((i) => i._id !== id));
  const indexOf = (id: string) => items.findIndex((i) => i._id === id);

  const forTemplate = (t: ScenarioTemplate): Scenario =>
    items.find((i) => i.template_key === t.key) ?? {
      _id: "",
      template_key: t.key,
      title: t.title,
      example_message: t.example_message,
      handling_method: t.enforces_suppression ? "apply_suppression" : t.default_handling_method,
      enabled: false,
    };

  const row = (t: ScenarioTemplate) => {
    const s = forTemplate(t);
    return (
      <ScenarioRow
        key={t.key}
        p={p}
        scenario={s}
        template={t}
        errorIndex={s._id ? indexOf(s._id) : -1}
        onChange={(next) => upsert({ ...next, _id: next._id || ulid() })}
      />
    );
  };

  return (
    <div className="space-y-3">
      {templates.length === 0 && adapter.mode === "preview" ? (
        <p className="text-sm text-muted-foreground">The standard scenarios appear here in the live form.</p>
      ) : null}
      {essential.length ? <ul className="space-y-2">{essential.map(row)}</ul> : null}
      {others.length ? (
        <Collapsible open={moreOpen} onOpenChange={setMoreOpen}>
          <CollapsibleTrigger className="inline-flex min-h-8 items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            <ChevronDownIcon className={cn("size-4 transition-transform", moreOpen && "rotate-180")} aria-hidden />
            {moreOpen ? "Show fewer scenarios" : `Show more scenarios (${others.length})`}
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-2">
            <ul className="space-y-2">{others.map(row)}</ul>
          </CollapsibleContent>
        </Collapsible>
      ) : null}

      {customs.length ? (
        <div className="space-y-2 pt-2">
          <p className="text-sm font-medium">Your custom scenarios</p>
          <ul className="space-y-2">
            {customs.map((s) => (
              <ScenarioRow key={s._id} p={p} scenario={s} errorIndex={indexOf(s._id)} onChange={upsert} onRemove={() => remove(s._id)} />
            ))}
          </ul>
        </div>
      ) : null}

      {!p.disabled ? (
        <Button
          type="button"
          variant="outline"
          id={templates.length === 0 && customs.length === 0 ? p.id : undefined}
          onClick={() =>
            upsert({
              _id: ulid(),
              template_key: null,
              title: "",
              example_message: "",
              handling_method: "custom",
              enabled: true,
            })
          }
        >
          <PlusIcon aria-hidden />
          {addLabel}
        </Button>
      ) : null}
    </div>
  );
}

function ScenarioRow({
  p,
  scenario,
  template,
  errorIndex,
  onChange,
  onRemove,
}: {
  p: FieldProps;
  scenario: Scenario;
  template?: ScenarioTemplate;
  errorIndex: number;
  onChange: (s: Scenario) => void;
  onRemove?: () => void;
}) {
  const { errors, answers } = useFormRuntime();
  const custom = !template;
  const [open, setOpen] = useState(custom && !scenario.title);
  const baseId = `${p.id}-${template?.key ?? scenario._id}`;
  const set = (patch: Partial<Scenario>) => onChange({ ...scenario, ...patch });
  const locked = !!template?.enforces_suppression;
  const source = (p.field.settings?.source as string | undefined) ?? "reply";
  const serviceOpts = referenceOptions({ ...p.field, settings: { source_group: "services", source_label_key: "name" } }, answers);
  const icpOpts = referenceOptions({ ...p.field, settings: { source_group: "icp_profiles", source_label_key: "name" } }, answers);
  const rowErrors = errorIndex >= 0 ? Object.entries(errors).filter(([k]) => k === `${p.path}.${errorIndex}` || k.startsWith(`${p.path}.${errorIndex}.`)) : [];
  const title = scenario.title || (custom ? "New custom scenario" : "");
  const expanded = scenario.enabled && (open || custom);

  return (
    <li className={cn("rounded-lg border", scenario.enabled ? "bg-background" : "bg-secondary/40")}>
      <div className="flex items-start gap-3 p-3">
        <Switch
          id={`${baseId}-enabled`}
          checked={scenario.enabled}
          disabled={p.disabled}
          onCheckedChange={(c) => {
            set({ enabled: c });
            if (c) setOpen(true);
          }}
          aria-label={`Use scenario: ${title}`}
          className="mt-0.5"
        />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={`${baseId}-enabled`} className="text-sm font-medium">
              {title}
            </label>
            {template?.is_essential ? <Badge variant="secondary">Essential</Badge> : null}
          </div>
          {scenario.example_message && !custom ? (
            <p className="text-sm text-muted-foreground">“{scenario.example_message}”</p>
          ) : null}
          {template?.guidance ? <p className="text-xs whitespace-pre-line text-muted-foreground">{template.guidance}</p> : null}
        </div>
        {scenario.enabled && !custom ? (
          <Button type="button" variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Hide details" : "Edit details"}
          </Button>
        ) : null}
      </div>

      {expanded ? (
        <div className="grid gap-4 border-t p-3 sm:p-4">
          {custom ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor={`${baseId}-title`}>Scenario</Label>
                <Input
                  id={`${baseId}-title`}
                  placeholder="e.g. What if a prospect asks about integrations?"
                  disabled={p.disabled}
                  value={str(scenario.title)}
                  onChange={(e) => set({ title: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${baseId}-example`}>Example prospect message</Label>
                <Input id={`${baseId}-example`} disabled={p.disabled} value={str(scenario.example_message)} onChange={(e) => set({ example_message: e.target.value })} />
              </div>
            </>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor={`${baseId}-method`}>How should we handle it?</Label>
            {locked ? (
              <p id={`${baseId}-method`} className="flex items-start gap-2 rounded-md bg-secondary p-2.5 text-sm">
                <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                Opt-out requests are always honoured: we stop contacting the person and add them to suppression. This cannot be changed.
              </p>
            ) : (
              <Select value={scenario.handling_method ?? ""} disabled={p.disabled} onValueChange={(v) => set({ handling_method: v })}>
                <SelectTrigger id={`${baseId}-method`} className="w-full max-w-md">
                  <SelectValue placeholder="Choose a handling method" />
                </SelectTrigger>
                <SelectContent>
                  {HANDLING_METHODS.filter((m) => m.value !== "apply_suppression" || source === "reply").map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          {source === "reply" ? (
            <div className="space-y-1.5">
              <Label htmlFor={`${baseId}-response`}>Approved response</Label>
              <Textarea
                id={`${baseId}-response`}
                rows={3}
                disabled={p.disabled}
                placeholder="What we are allowed to say"
                value={str(scenario.approved_response)}
                onChange={(e) => set({ approved_response: e.target.value })}
              />
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor={`${baseId}-instructions`}>Additional instructions</Label>
            <Textarea
              id={`${baseId}-instructions`}
              rows={2}
              disabled={p.disabled}
              value={str(scenario.instructions)}
              onChange={(e) => set({ instructions: e.target.value })}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${baseId}-escalation`}>Escalation contact</Label>
              <Input
                id={`${baseId}-escalation`}
                disabled={p.disabled}
                placeholder="Name or email"
                value={str(scenario.escalation_contact)}
                onChange={(e) => set({ escalation_contact: e.target.value })}
              />
            </div>
            {source === "reply" ? (
              <div className="space-y-1.5">
                <Label htmlFor={`${baseId}-followup`}>Follow-up timing</Label>
                <Input
                  id={`${baseId}-followup`}
                  disabled={p.disabled}
                  placeholder="e.g. After 3 business days"
                  value={str(scenario.follow_up_timing)}
                  onChange={(e) => set({ follow_up_timing: e.target.value })}
                />
              </div>
            ) : null}
          </div>
          {source === "reply" && (serviceOpts.length || icpOpts.length) ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {serviceOpts.length ? (
                <RefSelect id={`${baseId}-service`} label="Relevant service" options={serviceOpts} value={scenario.service ?? null} disabled={p.disabled} onChange={(v) => set({ service: v })} />
              ) : null}
              {icpOpts.length ? (
                <RefSelect id={`${baseId}-icp`} label="Relevant ICP" options={icpOpts} value={scenario.icp ?? null} disabled={p.disabled} onChange={(v) => set({ icp: v })} />
              ) : null}
            </div>
          ) : null}
          {onRemove && !p.disabled ? (
            <div>
              <ConfirmDialog
                title="Remove this custom scenario?"
                destructive
                confirmLabel="Remove"
                onConfirm={onRemove}
                trigger={
                  <Button type="button" variant="ghost" size="sm">
                    <Trash2Icon aria-hidden />
                    Remove scenario
                  </Button>
                }
              />
            </div>
          ) : null}
        </div>
      ) : null}
      {rowErrors.length ? (
        <div className="border-t px-3 py-2 text-sm text-destructive" role="alert">
          {rowErrors.map(([k, m]) => (
            <p key={k}>{m[0]}</p>
          ))}
        </div>
      ) : null}
    </li>
  );
}

const NONE = "__none__";

function RefSelect({
  id,
  label,
  options,
  value,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  options: { value: string; label: string }[];
  value: string | null;
  disabled: boolean;
  onChange: (v: string | null) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value && options.some((o) => o.value === value) ? value : NONE} disabled={disabled} onValueChange={(v) => onChange(v === NONE ? null : v)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>Any</SelectItem>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
