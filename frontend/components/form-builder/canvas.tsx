"use client";

import { useState } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  ChevronUp,
  Copy,
  GitBranch,
  GripVertical,
  Plus,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { FieldType, FormField, FormSchema, FormSection } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ConditionBuilder } from "./condition-builder";
import type { EditorOps, Selection } from "./editor-ops";
import { FieldPalette } from "./field-palette";
import { countRules, earlierFields, findField, KEY_HELP, type Issue } from "./schema-utils";
import { FIELD_TYPE_INFO, KEY_PATTERN, NOT_NESTABLE, typeLabel, type BuilderMeta } from "./types";

type CanvasProps = {
  schema: FormSchema;
  section: FormSection | null;
  selection: Selection;
  onSelect: (s: Selection) => void;
  issues: Issue[];
  readOnly: boolean;
  meta: BuilderMeta;
  publishedKeys: Map<string, string>;
  ops: EditorOps;
};

export function Canvas(props: CanvasProps) {
  const { schema, section, selection, readOnly, ops } = props;
  if (selection.kind === "form" || !section) {
    return <FormSettingsCard schema={schema} readOnly={readOnly} onChange={ops.updateForm} />;
  }
  return <SectionCanvas key={section.uid} {...props} section={section} />;
}

/* ---------------- Form-level settings ---------------- */

function FormSettingsCard({ schema, readOnly, onChange }: { schema: FormSchema; readOnly: boolean; onChange: (p: Partial<FormSchema>) => void }) {
  const settings = schema.settings ?? {};
  const setSetting = (key: string, value: string) => onChange({ settings: { ...settings, [key]: value } });
  return (
    <section aria-labelledby="form-settings-title" className="rounded-lg border bg-background p-4 sm:p-6">
      <h2 id="form-settings-title" className="text-base font-medium">
        Form settings
      </h2>
      <p className="mb-4 text-sm text-muted-foreground">Shown to clients at the start and end of the form. Plain text only.</p>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="form-title">Form title</FieldLabel>
          <Input id="form-title" value={schema.title ?? ""} maxLength={255} disabled={readOnly} onChange={(e) => onChange({ title: e.target.value })} />
        </Field>
        <Field>
          <FieldLabel htmlFor="form-description">Introduction</FieldLabel>
          <Textarea
            id="form-description"
            rows={3}
            maxLength={5000}
            value={schema.description ?? ""}
            disabled={readOnly}
            onChange={(e) => onChange({ description: e.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="form-review-intro">Review step introduction</FieldLabel>
          <Textarea
            id="form-review-intro"
            rows={2}
            maxLength={5000}
            value={settings.review_intro ?? ""}
            disabled={readOnly}
            onChange={(e) => setSetting("review_intro", e.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="form-confirm-title">Confirmation title</FieldLabel>
          <Input
            id="form-confirm-title"
            maxLength={255}
            value={settings.confirmation_title ?? ""}
            disabled={readOnly}
            onChange={(e) => setSetting("confirmation_title", e.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="form-confirm-message">Confirmation message</FieldLabel>
          <Textarea
            id="form-confirm-message"
            rows={3}
            maxLength={5000}
            value={settings.confirmation_message ?? ""}
            disabled={readOnly}
            onChange={(e) => setSetting("confirmation_message", e.target.value)}
          />
          <FieldDescription>Shown after the client submits.</FieldDescription>
        </Field>
      </FieldGroup>
    </section>
  );
}

/* ---------------- Section ---------------- */

function SectionCanvas({ schema, section, selection, onSelect, issues, readOnly, meta, publishedKeys, ops }: CanvasProps & { section: FormSection }) {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const sectionIssues = issues.filter((i) => i.sectionUid === section.uid && !i.fieldUid);
  const publishedKey = publishedKeys.get(section.uid);
  const keyInvalid = !KEY_PATTERN.test(section.key);
  const selectedUid = selection.kind === "field" ? selection.uid : null;
  const selectedTop = selectedUid ? findField(schema, selectedUid) : null;
  const insertIndex =
    selectedTop && schema.sections[selectedTop.loc.sIdx]?.uid === section.uid ? selectedTop.loc.fIdx + 1 : section.fields.length;
  const sources = earlierFields(schema, { kind: "section", uid: section.uid });

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <section aria-labelledby="section-settings-title" className="rounded-lg border bg-background p-4 sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-2">
          <div>
            <h2 id="section-settings-title" className="text-base font-medium">
              Section
            </h2>
            <p className="text-sm text-muted-foreground">Sections are the steps clients move through.</p>
          </div>
          {!readOnly ? (
            <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setDeleteOpen(true)} disabled={schema.sections.length <= 1}>
              <Trash2 aria-hidden />
              Delete section
            </Button>
          ) : null}
        </div>
        {sectionIssues.length ? (
          <ul className="mb-4 space-y-1 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert">
            {sectionIssues.map((i, n) => (
              <li key={n} className="flex gap-2">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                {i.message}
              </li>
            ))}
          </ul>
        ) : null}
        <FieldGroup>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="section-title">Title</FieldLabel>
              <Input
                id="section-title"
                value={section.title}
                maxLength={255}
                disabled={readOnly}
                onChange={(e) => ops.updateSection(section.uid, { title: e.target.value })}
              />
            </Field>
            <Field data-invalid={keyInvalid}>
              <FieldLabel htmlFor="section-key">Key</FieldLabel>
              <Input
                id="section-key"
                value={section.key}
                maxLength={100}
                disabled={readOnly}
                className="font-mono text-xs"
                aria-invalid={keyInvalid}
                aria-describedby="section-key-help"
                onChange={(e) => ops.updateSection(section.uid, { key: e.target.value.toLowerCase() })}
              />
              <FieldDescription id="section-key-help">
                {keyInvalid ? <span className="text-destructive">{KEY_HELP}</span> : "Stable identifier used in exports and conditions."}
                {publishedKey && publishedKey !== section.key ? (
                  <span className="mt-1 block text-warning">Published as “{publishedKey}”. Changing a published key affects exports and integrations.</span>
                ) : null}
              </FieldDescription>
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="section-description">Description</FieldLabel>
            <Textarea
              id="section-description"
              rows={2}
              maxLength={5000}
              value={section.description ?? ""}
              disabled={readOnly}
              onChange={(e) => ops.updateSection(section.uid, { description: e.target.value })}
            />
            <FieldDescription>Plain text. Line breaks are kept.</FieldDescription>
          </Field>
          <Field orientation="horizontal">
            <Switch
              id="section-optional"
              checked={!!section.settings?.optional}
              disabled={readOnly}
              onCheckedChange={(v) => ops.updateSection(section.uid, { settings: { ...section.settings, optional: v } })}
            />
            <FieldLabel htmlFor="section-optional" className="font-normal">
              Optional section (clients may skip it)
            </FieldLabel>
          </Field>
          <div>
            <h3 className="mb-1 flex items-center gap-2 text-sm font-medium">
              <GitBranch className="size-4 text-muted-foreground" aria-hidden />
              Show this section only when…
            </h3>
            <ConditionBuilder
              idPrefix={`section-${section.uid}`}
              value={section.conditions ?? null}
              sources={sources}
              operators={meta.operators}
              readOnly={readOnly}
              onChange={(conditions) => ops.updateSection(section.uid, { conditions })}
              emptyHint={sources.length ? "Always shown." : "Always shown. Conditions can use fields from earlier sections only."}
            />
          </div>
        </FieldGroup>
      </section>

      <section aria-labelledby="section-fields-title" className="rounded-lg border bg-background">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 id="section-fields-title" className="text-sm font-medium">
            Fields <span className="text-muted-foreground">({section.fields.length})</span>
          </h2>
          {!readOnly ? (
            <Button size="sm" onClick={() => setPaletteOpen(true)}>
              <Plus aria-hidden />
              Add field
            </Button>
          ) : null}
        </div>
        {section.fields.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">This section has no fields yet.</p>
        ) : (
          <ol className="divide-y">
            {section.fields.map((field, i) => (
              <li key={field.uid}>
                <FieldCard
                  field={field}
                  index={i}
                  count={section.fields.length}
                  selected={selectedUid === field.uid}
                  selectedUid={selectedUid}
                  onSelect={onSelect}
                  issues={issues}
                  readOnly={readOnly}
                  published={publishedKeys.has(field.uid)}
                  isPublished={(uid) => publishedKeys.has(uid)}
                  allowed={meta.field_types}
                  ops={ops}
                />
              </li>
            ))}
          </ol>
        )}
      </section>

      <FieldPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        allowed={meta.field_types}
        onPick={(type) => ops.addField(section.uid, type, insertIndex)}
      />
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        destructive
        title={`Delete “${section.title}”?`}
        description={
          section.fields.length
            ? `The section and its ${section.fields.length} field${section.fields.length === 1 ? "" : "s"} are removed from the draft.${
                section.fields.some((f) => publishedKeys.has(f.uid))
                  ? " Some fields are in the published version; consider archiving them instead so answers stay visible."
                  : ""
              }`
            : "The empty section is removed from the draft."
        }
        confirmLabel="Delete section"
        onConfirm={() => ops.deleteSection(section.uid)}
      />
    </div>
  );
}

/* ---------------- Field card ---------------- */

function FieldCard({
  field,
  index,
  count,
  selected,
  selectedUid,
  onSelect,
  issues,
  readOnly,
  published,
  allowed,
  ops,
  child,
  dragHandle,
  isPublished,
}: {
  field: FormField;
  index: number;
  count: number;
  selected: boolean;
  selectedUid: string | null;
  onSelect: (s: Selection) => void;
  issues: Issue[];
  readOnly: boolean;
  published: boolean;
  allowed: string[];
  ops: EditorOps;
  child?: boolean;
  dragHandle?: React.ReactNode;
  isPublished: (uid: string) => boolean;
}) {
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const info = FIELD_TYPE_INFO[field.type];
  const fieldIssues = issues.filter((i) => i.fieldUid === field.uid);
  const hasError = fieldIssues.some((i) => i.severity === "error");
  const rules = countRules(field.conditions);

  return (
    <div className={cn("group/card relative", selected && "bg-muted/60", field.archived && "opacity-70")}>
      <div className={cn("flex items-start gap-2 px-3 py-3", child && "py-2")}>
        {dragHandle}
        <button
          type="button"
          onClick={() => onSelect({ kind: "field", uid: field.uid })}
          aria-current={selected ? "true" : undefined}
          className="flex min-w-0 flex-1 items-start gap-3 rounded-md p-1 text-left focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {info ? <info.icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden /> : null}
          <span className="min-w-0 flex-1">
            <span className={cn("block text-sm font-medium break-words", field.archived && "line-through")}>
              {field.label || <span className="text-muted-foreground">Untitled</span>}
              {field.required ? (
                <span className="ml-1 text-destructive" aria-label="required">
                  *
                </span>
              ) : null}
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <span>{typeLabel(field.type)}</span>
              <span aria-hidden>·</span>
              <code className="font-mono">{field.key}</code>
              {field.visibility === "advanced" ? <Badge variant="outline">Show more</Badge> : null}
              {rules ? (
                <Badge variant="outline">
                  <GitBranch aria-hidden />
                  {rules} condition{rules === 1 ? "" : "s"}
                </Badge>
              ) : null}
              {field.sensitivity && field.sensitivity !== "normal" ? <Badge variant="outline">{field.sensitivity}</Badge> : null}
              {field.archived ? <Badge variant="secondary">Archived</Badge> : null}
              {fieldIssues.length ? (
                <Badge variant="outline" className={hasError ? "border-destructive/40 text-destructive" : "border-warning/40 text-warning"}>
                  <TriangleAlert aria-hidden />
                  {fieldIssues.length} {hasError ? "problem" : "warning"}
                  {fieldIssues.length === 1 ? "" : "s"}
                </Badge>
              ) : null}
            </span>
          </span>
        </button>
        {!readOnly ? (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-0.5">
            <Button variant="ghost" size="icon-sm" aria-label={`Move ${field.label} up`} disabled={index === 0} onClick={() => ops.moveFieldBy(field.uid, -1)}>
              <ChevronUp aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Move ${field.label} down`}
              disabled={index === count - 1}
              onClick={() => ops.moveFieldBy(field.uid, 1)}
            >
              <ChevronDown aria-hidden />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label={`Duplicate ${field.label}`} onClick={() => ops.duplicateField(field.uid)}>
              <Copy aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={field.archived ? `Restore ${field.label}` : `Archive ${field.label}`}
              title={field.archived ? "Restore" : "Archive (hide from clients, keep collected answers)"}
              onClick={() => ops.setArchived(field.uid, !field.archived)}
            >
              {field.archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
            </Button>
            <Button variant="ghost" size="icon-sm" className="text-destructive" aria-label={`Delete ${field.label}`} onClick={() => setDeleteOpen(true)}>
              <Trash2 aria-hidden />
            </Button>
          </div>
        ) : null}
      </div>

      {field.type === "repeatable_group" ? (
        <div className="mb-3 ml-10 mr-3 rounded-md border bg-background">
          <div className="flex items-center justify-between border-b px-3 py-2">
            <span className="text-xs font-medium text-muted-foreground">Fields in each {String(field.settings?.item_label || "item").toLowerCase()}</span>
            {!readOnly ? (
              <Button size="xs" variant="outline" onClick={() => setPaletteOpen(true)}>
                <Plus aria-hidden />
                Add to group
              </Button>
            ) : null}
          </div>
          <ChildList
            group={field}
            selectedUid={selectedUid}
            onSelect={onSelect}
            issues={issues}
            readOnly={readOnly}
            allowed={allowed}
            ops={ops}
            isPublished={isPublished}
          />
        </div>
      ) : null}

      <FieldPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        title={`Add a field to “${field.label}”`}
        allowed={allowed.filter((t) => !NOT_NESTABLE.includes(t as FieldType))}
        onPick={(type) => ops.addChild(field.uid, type)}
      />
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        destructive
        title={`Delete “${field.label}”?`}
        description={
          published
            ? "This field exists in the published version, so clients may already have answered it. Archive it instead to hide it while keeping the field and its answers in exports and past submissions. Deleting removes it from the next version."
            : "The field is removed from the draft."
        }
        confirmLabel="Delete field"
        onConfirm={() => ops.deleteField(field.uid)}
      />
    </div>
  );
}

function ChildList({
  group,
  selectedUid,
  onSelect,
  issues,
  readOnly,
  allowed,
  ops,
  isPublished,
}: {
  group: FormField;
  selectedUid: string | null;
  onSelect: (s: Selection) => void;
  issues: Issue[];
  readOnly: boolean;
  allowed: string[];
  ops: EditorOps;
  isPublished: (uid: string) => boolean;
}) {
  const children = group.fields ?? [];
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = children.findIndex((c) => c.uid === e.active.id);
    const to = children.findIndex((c) => c.uid === e.over!.id);
    if (from >= 0 && to >= 0) ops.reorderChildren(group.uid, from, to);
  };
  if (children.length === 0) {
    return (
      <p className="flex items-center gap-2 p-3 text-sm text-destructive">
        <TriangleAlert className="size-4" aria-hidden />
        Repeatable groups need at least one field.
      </p>
    );
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={children.map((c) => c.uid)} strategy={verticalListSortingStrategy}>
        <ol className="divide-y">
          {children.map((c, i) => (
            <SortableChild
              key={c.uid}
              field={c}
              index={i}
              count={children.length}
              selectedUid={selectedUid}
              onSelect={onSelect}
              issues={issues}
              readOnly={readOnly}
              allowed={allowed}
              ops={ops}
              isPublished={isPublished}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function SortableChild(props: {
  field: FormField;
  index: number;
  count: number;
  selectedUid: string | null;
  onSelect: (s: Selection) => void;
  issues: Issue[];
  readOnly: boolean;
  allowed: string[];
  ops: EditorOps;
  isPublished: (uid: string) => boolean;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: props.field.uid,
    disabled: props.readOnly,
  });
  const handle = props.readOnly ? null : (
    <button
      type="button"
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      aria-label={`Reorder ${props.field.label} within the group`}
      className="mt-1 flex size-6 shrink-0 cursor-grab items-center justify-center rounded text-muted-foreground hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <GripVertical className="size-3.5" aria-hidden />
    </button>
  );
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn(isDragging && "opacity-50")}>
      <FieldCard
        {...props}
        selected={props.selectedUid === props.field.uid}
        published={props.isPublished(props.field.uid)}
        child
        dragHandle={handle}
      />
    </li>
  );
}

