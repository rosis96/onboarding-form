"use client";

import { useMemo, useState } from "react";
import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Archive, GitBranch, GripVertical, Plus, Settings2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FormField, FormSchema, FormSection } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { Selection } from "./editor-ops";
import { findField, type Issue } from "./schema-utils";
import { FIELD_TYPE_INFO, typeLabel } from "./types";

const sid = (uid: string) => `s:${uid}`;
const fid = (uid: string) => `f:${uid}`;
const eid = (uid: string) => `end:${uid}`;

export function Outline({
  schema,
  selection,
  onSelect,
  issues,
  readOnly,
  onAddSection,
  onMoveSection,
  onMoveField,
}: {
  schema: FormSchema;
  selection: Selection;
  onSelect: (s: Selection) => void;
  issues: Issue[];
  readOnly: boolean;
  onAddSection: () => void;
  onMoveSection: (from: number, to: number) => void;
  onMoveField: (uid: string, sectionUid: string, index: number) => void;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const issueUids = useMemo(() => {
    const set = new Set<string>();
    for (const i of issues) {
      if (i.severity !== "error") continue;
      if (i.fieldUid) set.add(i.fieldUid);
      if (i.sectionUid) set.add(i.sectionUid);
    }
    return set;
  }, [issues]);

  const labelFor = (id: string) => {
    const [kind, uid] = id.split(":");
    if (kind === "s") return `section ${schema.sections.find((s) => s.uid === uid)?.title ?? ""}`;
    if (kind === "end") return `end of section ${schema.sections.find((s) => s.uid === uid)?.title ?? ""}`;
    return `field ${findField(schema, uid)?.field.label ?? ""}`;
  };

  // Sections only collide with sections; fields collide with fields and section end zones.
  const collision: CollisionDetection = (args) => {
    const active = String(args.active.id);
    const prefixes = active.startsWith("s:") ? ["s:"] : ["f:", "end:"];
    return closestCenter({
      ...args,
      droppableContainers: args.droppableContainers.filter((c) => prefixes.some((p) => String(c.id).startsWith(p))),
    });
  };

  const onDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id));
  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    if (!e.over) return;
    const active = String(e.active.id);
    const over = String(e.over.id);
    if (active === over) return;
    if (active.startsWith("s:") && over.startsWith("s:")) {
      const from = schema.sections.findIndex((s) => sid(s.uid) === active);
      const to = schema.sections.findIndex((s) => sid(s.uid) === over);
      if (from >= 0 && to >= 0) onMoveSection(from, to);
      return;
    }
    if (!active.startsWith("f:")) return;
    const uid = active.slice(2);
    const from = findField(schema, uid);
    if (!from) return;
    if (over.startsWith("end:")) {
      const sectionUid = over.slice(4);
      const section = schema.sections.find((s) => s.uid === sectionUid);
      if (!section) return;
      const sameSection = schema.sections[from.loc.sIdx].uid === sectionUid;
      onMoveField(uid, sectionUid, sameSection ? section.fields.length - 1 : section.fields.length);
      return;
    }
    if (over.startsWith("f:")) {
      const target = findField(schema, over.slice(2));
      if (!target || target.loc.cIdx !== null) return;
      onMoveField(uid, schema.sections[target.loc.sIdx].uid, target.loc.fIdx);
    }
  };

  const activeLabel = activeId ? labelFor(activeId).replace(/^(section|field) /, "") : null;

  return (
    <nav aria-label="Form outline" className="rounded-lg border bg-background lg:sticky lg:top-4">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <h2 className="text-sm font-medium">Outline</h2>
        {!readOnly ? (
          <Button size="xs" variant="ghost" onClick={onAddSection}>
            <Plus aria-hidden />
            Section
          </Button>
        ) : null}
      </div>
      <div className="max-h-[70vh] overflow-y-auto p-2">
        <button
          type="button"
          onClick={() => onSelect({ kind: "form" })}
          aria-current={selection.kind === "form" ? "true" : undefined}
          className={cn(
            "mb-1 flex min-h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
            selection.kind === "form" && "bg-muted font-medium",
          )}
        >
          <Settings2 className="size-4 text-muted-foreground" aria-hidden />
          Form settings
        </button>
        <DndContext
          sensors={sensors}
          collisionDetection={collision}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onDragCancel={() => setActiveId(null)}
          accessibility={{
            announcements: {
              onDragStart: ({ active }) => `Picked up ${labelFor(String(active.id))}.`,
              onDragOver: ({ active, over }) => (over ? `${labelFor(String(active.id))} is over ${labelFor(String(over.id))}.` : undefined),
              onDragEnd: ({ active, over }) => (over ? `Dropped ${labelFor(String(active.id))} at ${labelFor(String(over.id))}.` : "Dropped."),
              onDragCancel: ({ active }) => `Cancelled moving ${labelFor(String(active.id))}.`,
            },
            screenReaderInstructions: {
              draggable: "To reorder, press space or enter to pick up, use the arrow keys to move, then press space or enter to drop. Press escape to cancel.",
            },
          }}
        >
          <SortableContext items={schema.sections.map((s) => sid(s.uid))} strategy={verticalListSortingStrategy}>
            <ol className="space-y-1">
              {schema.sections.map((section, i) => (
                <SortableSection
                  key={section.uid}
                  section={section}
                  index={i}
                  selection={selection}
                  onSelect={onSelect}
                  issueUids={issueUids}
                  readOnly={readOnly}
                  draggingField={!!activeId?.startsWith("f:")}
                />
              ))}
            </ol>
          </SortableContext>
          <DragOverlay>
            {activeLabel ? <div className="rounded-md border bg-background px-2 py-1 text-sm shadow-sm">{activeLabel}</div> : null}
          </DragOverlay>
        </DndContext>
        {schema.sections.length === 0 ? <p className="p-2 text-sm text-muted-foreground">No sections yet.</p> : null}
      </div>
    </nav>
  );
}

function SortableSection({
  section,
  index,
  selection,
  onSelect,
  issueUids,
  readOnly,
  draggingField,
}: {
  section: FormSection;
  index: number;
  selection: Selection;
  onSelect: (s: Selection) => void;
  issueUids: Set<string>;
  readOnly: boolean;
  draggingField: boolean;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: sid(section.uid),
    disabled: readOnly,
  });
  const { setNodeRef: setEndRef, isOver: endIsOver } = useDroppable({ id: eid(section.uid), disabled: readOnly });
  const selected = selection.kind === "section" && selection.uid === section.uid;
  const hasIssue = issueUids.has(section.uid);

  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn(isDragging && "opacity-50")}>
      <div className={cn("flex items-center gap-1 rounded-md", selected && "bg-muted")}>
        {!readOnly ? (
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={`Reorder section ${section.title}`}
            className="flex size-7 shrink-0 cursor-grab items-center justify-center rounded text-muted-foreground hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <GripVertical className="size-4" aria-hidden />
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => onSelect({ kind: "section", uid: section.uid })}
          aria-current={selected ? "true" : undefined}
          className="flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-1 text-left text-sm font-medium hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <span className="text-xs text-muted-foreground tabular-nums">{index + 1}.</span>
          <span className="truncate">{section.title || "Untitled section"}</span>
          {section.conditions?.rules.length ? <GitBranch className="size-3.5 shrink-0 text-muted-foreground" aria-label="Conditional" /> : null}
          {hasIssue ? <TriangleAlert className="ml-auto size-3.5 shrink-0 text-destructive" aria-label="Has problems" /> : null}
        </button>
      </div>
      <SortableContext items={section.fields.map((f) => fid(f.uid))} strategy={verticalListSortingStrategy}>
        <ol className="ml-3 border-l pl-1">
          {section.fields.map((field) => (
            <SortableField key={field.uid} field={field} selection={selection} onSelect={onSelect} issueUids={issueUids} readOnly={readOnly} />
          ))}
        </ol>
      </SortableContext>
      <div
        ref={setEndRef}
        className={cn(
          "ml-4 rounded text-xs text-muted-foreground",
          draggingField ? "my-1 border border-dashed px-2 py-1" : section.fields.length ? "h-1" : "px-2 py-1",
          endIsOver && "border-primary bg-muted",
        )}
      >
        {draggingField ? "Move to end of section" : section.fields.length ? null : "No fields"}
      </div>
    </li>
  );
}

function SortableField({
  field,
  selection,
  onSelect,
  issueUids,
  readOnly,
}: {
  field: FormField;
  selection: Selection;
  onSelect: (s: Selection) => void;
  issueUids: Set<string>;
  readOnly: boolean;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: fid(field.uid),
    disabled: readOnly,
  });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn(isDragging && "opacity-50")}>
      <div className="flex items-center">
        {!readOnly ? (
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={`Reorder field ${field.label}`}
            className="flex size-6 shrink-0 cursor-grab items-center justify-center rounded text-muted-foreground hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <GripVertical className="size-3.5" aria-hidden />
          </button>
        ) : null}
        <FieldRow field={field} selection={selection} onSelect={onSelect} hasIssue={issueUids.has(field.uid)} />
      </div>
      {field.type === "repeatable_group" && field.fields?.length ? (
        <ol className="ml-7 border-l pl-1">
          {field.fields.map((child) => (
            <li key={child.uid}>
              <FieldRow field={child} selection={selection} onSelect={onSelect} hasIssue={issueUids.has(child.uid)} small />
            </li>
          ))}
        </ol>
      ) : null}
    </li>
  );
}

function FieldRow({
  field,
  selection,
  onSelect,
  hasIssue,
  small,
}: {
  field: FormField;
  selection: Selection;
  onSelect: (s: Selection) => void;
  hasIssue: boolean;
  small?: boolean;
}) {
  const Icon = FIELD_TYPE_INFO[field.type]?.icon;
  const selected = selection.kind === "field" && selection.uid === field.uid;
  return (
    <button
      type="button"
      onClick={() => onSelect({ kind: "field", uid: field.uid })}
      aria-current={selected ? "true" : undefined}
      title={`${field.label} (${typeLabel(field.type)})`}
      className={cn(
        "flex min-h-7 min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 text-left hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
        small ? "text-xs" : "text-sm",
        selected && "bg-muted font-medium",
        field.archived && "text-muted-foreground line-through",
      )}
    >
      {Icon ? <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden /> : null}
      <span className="truncate">{field.label || field.key}</span>
      {field.required ? <span className="text-destructive" aria-label="Required">*</span> : null}
      {field.conditions?.rules.length ? <GitBranch className="size-3 shrink-0 text-muted-foreground" aria-label="Conditional" /> : null}
      {field.archived ? <Archive className="size-3 shrink-0" aria-label="Archived" /> : null}
      {hasIssue ? <TriangleAlert className="ml-auto size-3.5 shrink-0 text-destructive" aria-label="Has problems" /> : null}
    </button>
  );
}
