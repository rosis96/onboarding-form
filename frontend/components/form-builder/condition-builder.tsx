"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ConditionGroup, ConditionOperator, ConditionRule, FieldType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { isGroup, type SourceField } from "./schema-utils";
import { MULTI_TYPES, NUMERIC_TYPES, OPERATOR_LABELS, OPTION_TYPES, TEXT_TYPES } from "./types";

const EMPTY_OPS: ConditionOperator[] = ["is_empty", "is_not_empty"];

/** Operators that make sense for a source field type (intersected with the backend's list). */
export function operatorsFor(type: FieldType | undefined, allowed: string[]): ConditionOperator[] {
  let ops: ConditionOperator[];
  if (!type) ops = ["equals", "not_equals", ...EMPTY_OPS];
  else if (MULTI_TYPES.includes(type)) ops = ["includes_option", "contains", "not_contains", ...EMPTY_OPS];
  else if (OPTION_TYPES.includes(type) || type === "yes_no" || type === "country" || type === "timezone") ops = ["equals", "not_equals", ...EMPTY_OPS];
  else if (NUMERIC_TYPES.includes(type) && type !== "numeric_range") ops = ["equals", "not_equals", "greater_than", "less_than", ...EMPTY_OPS];
  else if (type === "toggle" || type === "consent") ops = ["equals", ...EMPTY_OPS];
  else if (TEXT_TYPES.includes(type)) ops = ["equals", "not_equals", "contains", "not_contains", ...EMPTY_OPS];
  else if (type === "date" || type === "time") ops = ["equals", "not_equals", ...EMPTY_OPS];
  else ops = [...EMPTY_OPS];
  return ops.filter((o) => allowed.includes(o));
}

function blankRule(sources: SourceField[], allowed: string[]): ConditionRule {
  const source = sources[sources.length - 1];
  const operator = operatorsFor(source?.type, allowed)[0] ?? "is_not_empty";
  return { field: source?.key ?? "", operator, value: defaultValueFor(source, operator) };
}

function defaultValueFor(source: SourceField | undefined, operator: ConditionOperator): unknown {
  if (EMPTY_OPS.includes(operator)) return null;
  if (!source) return "";
  if (source.type === "toggle" || source.type === "consent") return true;
  if (source.type === "yes_no") return "yes";
  if (source.options?.length) return source.options[0].value;
  return "";
}

export function ConditionBuilder({
  idPrefix,
  value,
  onChange,
  sources,
  operators,
  readOnly,
  emptyHint = "Always shown.",
}: {
  idPrefix: string;
  value: ConditionGroup | null;
  onChange: (v: ConditionGroup | null) => void;
  sources: SourceField[];
  operators: string[];
  readOnly: boolean;
  emptyHint?: string;
}) {
  if (!value || value.rules.length === 0) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <span>{emptyHint}</span>
        {!readOnly ? (
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={sources.length === 0}
            onClick={() => onChange({ logic: "and", rules: [blankRule(sources, operators)] })}
          >
            <Plus aria-hidden />
            Add condition
          </Button>
        ) : null}
        {sources.length === 0 && !readOnly ? <span className="text-xs">No earlier fields are available to depend on.</span> : null}
      </div>
    );
  }
  return (
    <GroupEditor
      idPrefix={idPrefix}
      group={value}
      depth={0}
      sources={sources}
      operators={operators}
      readOnly={readOnly}
      onChange={(g) => onChange(g && g.rules.length ? g : null)}
    />
  );
}

function GroupEditor({
  idPrefix,
  group,
  depth,
  sources,
  operators,
  readOnly,
  onChange,
  onRemove,
}: {
  idPrefix: string;
  group: ConditionGroup;
  depth: number;
  sources: SourceField[];
  operators: string[];
  readOnly: boolean;
  onChange: (g: ConditionGroup | null) => void;
  onRemove?: () => void;
}) {
  const setRule = (i: number, rule: ConditionRule | ConditionGroup | null) => {
    const rules = [...group.rules];
    if (rule === null || (isGroup(rule) && rule.rules.length === 0)) rules.splice(i, 1);
    else rules[i] = rule;
    onChange(rules.length ? { ...group, rules } : null);
  };
  const logicId = `${idPrefix}-logic-${depth}`;

  return (
    <div className={cn("space-y-2", depth > 0 && "rounded-md border border-dashed p-3")}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor={logicId}>{depth === 0 ? "Show when" : "Group: when"}</label>
        <Select value={group.logic} disabled={readOnly} onValueChange={(v) => onChange({ ...group, logic: v as "and" | "or" })}>
          <SelectTrigger id={logicId} size="sm" className="w-auto">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="and">all (AND)</SelectItem>
            <SelectItem value="or">any (OR)</SelectItem>
          </SelectContent>
        </Select>
        <span>of these are true</span>
        {onRemove && !readOnly ? (
          <Button type="button" variant="ghost" size="icon-sm" className="ml-auto" aria-label="Remove condition group" onClick={onRemove}>
            <Trash2 aria-hidden />
          </Button>
        ) : null}
      </div>
      <ul className="space-y-2">
        {group.rules.map((rule, i) =>
          isGroup(rule) ? (
            <li key={i}>
              <GroupEditor
                idPrefix={`${idPrefix}-${i}`}
                group={rule}
                depth={depth + 1}
                sources={sources}
                operators={operators}
                readOnly={readOnly}
                onChange={(g) => setRule(i, g)}
                onRemove={() => setRule(i, null)}
              />
            </li>
          ) : (
            <li key={i}>
              <RuleEditor
                id={`${idPrefix}-${depth}-${i}`}
                rule={rule}
                sources={sources}
                operators={operators}
                readOnly={readOnly}
                onChange={(r) => setRule(i, r)}
                onRemove={() => setRule(i, null)}
              />
            </li>
          ),
        )}
      </ul>
      {!readOnly ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="xs" variant="outline" onClick={() => onChange({ ...group, rules: [...group.rules, blankRule(sources, operators)] })}>
            <Plus aria-hidden />
            Add rule
          </Button>
          {depth === 0 ? (
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() =>
                onChange({
                  ...group,
                  rules: [...group.rules, { logic: group.logic === "and" ? "or" : "and", rules: [blankRule(sources, operators)] }],
                })
              }
            >
              <Plus aria-hidden />
              Add group
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function RuleEditor({
  id,
  rule,
  sources,
  operators,
  readOnly,
  onChange,
  onRemove,
}: {
  id: string;
  rule: ConditionRule;
  sources: SourceField[];
  operators: string[];
  readOnly: boolean;
  onChange: (r: ConditionRule) => void;
  onRemove: () => void;
}) {
  const source = sources.find((s) => s.key === rule.field);
  const ops = operatorsFor(source?.type, operators);
  const opList = ops.includes(rule.operator) ? ops : [rule.operator, ...ops];
  const needsValue = !EMPTY_OPS.includes(rule.operator);
  const bySection = new Map<string, SourceField[]>();
  for (const s of sources) bySection.set(s.sectionTitle, [...(bySection.get(s.sectionTitle) ?? []), s]);

  return (
    <div className="grid gap-2 rounded-md bg-muted/50 p-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center">
      <Select
        value={rule.field || undefined}
        disabled={readOnly}
        onValueChange={(key) => {
          const next = sources.find((s) => s.key === key);
          const operator = operatorsFor(next?.type, operators).includes(rule.operator) ? rule.operator : (operatorsFor(next?.type, operators)[0] ?? "is_not_empty");
          onChange({ field: key, operator, value: defaultValueFor(next, operator) });
        }}
      >
        <SelectTrigger id={`${id}-field`} size="sm" className="w-full" aria-label="Field" aria-invalid={!source}>
          <SelectValue placeholder="Choose a field" />
        </SelectTrigger>
        <SelectContent>
          {!source && rule.field ? <SelectItem value={rule.field}>{rule.field} (not available)</SelectItem> : null}
          {[...bySection.entries()].map(([title, list]) => (
            <SelectGroup key={title}>
              <SelectLabel>{title}</SelectLabel>
              {list.map((s) => (
                <SelectItem key={s.uid} value={s.key}>
                  {s.label} <span className="text-muted-foreground">({s.key})</span>
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={rule.operator}
        disabled={readOnly}
        onValueChange={(op) => {
          const operator = op as ConditionOperator;
          onChange({ ...rule, operator, value: EMPTY_OPS.includes(operator) ? null : (rule.value ?? defaultValueFor(source, operator)) });
        }}
      >
        <SelectTrigger id={`${id}-op`} size="sm" className="w-full" aria-label="Operator">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {opList.map((o) => (
            <SelectItem key={o} value={o}>
              {OPERATOR_LABELS[o] ?? o}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {needsValue ? (
        <ValueInput id={`${id}-value`} source={source} value={rule.value} readOnly={readOnly} onChange={(v) => onChange({ ...rule, value: v })} />
      ) : (
        <span className="hidden sm:block" />
      )}
      {!readOnly ? (
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove rule" onClick={onRemove}>
          <Trash2 aria-hidden />
        </Button>
      ) : null}
    </div>
  );
}

function ValueInput({
  id,
  source,
  value,
  readOnly,
  onChange,
}: {
  id: string;
  source: SourceField | undefined;
  value: unknown;
  readOnly: boolean;
  onChange: (v: unknown) => void;
}) {
  const type = source?.type;
  let choices: { value: string; label: string }[] | null = null;
  if (source?.options?.length) choices = source.options.map((o) => ({ value: o.value, label: o.label || o.value }));
  else if (type === "yes_no")
    choices = [
      { value: "yes", label: String(source?.settings?.yes_label || "Yes") },
      { value: "no", label: String(source?.settings?.no_label || "No") },
      { value: "unsure", label: "Unsure" },
    ];

  if (type === "toggle" || type === "consent") {
    return (
      <Select value={value === false || value === "false" ? "false" : "true"} disabled={readOnly} onValueChange={(v) => onChange(v === "true")}>
        <SelectTrigger id={id} size="sm" className="w-full" aria-label="Value">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="true">{type === "consent" ? "Checked" : "On"}</SelectItem>
          <SelectItem value="false">{type === "consent" ? "Not checked" : "Off"}</SelectItem>
        </SelectContent>
      </Select>
    );
  }
  if (choices) {
    const current = typeof value === "string" && value !== "" ? value : undefined;
    return (
      <Select value={current} disabled={readOnly} onValueChange={onChange}>
        <SelectTrigger id={id} size="sm" className="w-full" aria-label="Value">
          <SelectValue placeholder="Choose an option" />
        </SelectTrigger>
        <SelectContent>
          {current && !choices.some((c) => c.value === current) ? <SelectItem value={current}>{current} (removed)</SelectItem> : null}
          {choices
            .filter((c) => c.value.trim() !== "")
            .map((c) => (
              <SelectItem key={c.value} value={c.value}>
                {c.label}
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
    );
  }
  const numeric = type === "number" || type === "currency";
  return (
    <Input
      id={id}
      aria-label="Value"
      className="h-7"
      type={numeric ? "number" : type === "date" ? "date" : type === "time" ? "time" : "text"}
      value={value === null || value === undefined ? "" : String(value)}
      disabled={readOnly}
      onChange={(e) => {
        const raw = e.target.value;
        onChange(numeric && raw !== "" && !Number.isNaN(Number(raw)) ? Number(raw) : raw);
      }}
    />
  );
}
