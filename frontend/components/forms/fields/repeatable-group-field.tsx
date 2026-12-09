"use client";

import { useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDownIcon, CopyIcon, GripVerticalIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { Button } from "@/components/ui/button";
import { isEmptyValue } from "@/lib/forms/conditions";
import { activeFields, itemContext, itemTitle, ulid } from "@/lib/forms/schema-utils";
import type { Answers, FormField } from "@/lib/types";
import { cn } from "@/lib/utils";
import { FieldList } from "../field-list";
import { useFormRuntime } from "../runtime";
import type { FieldProps } from "./types";

type Item = Answers & { _id?: string };

function asItems(v: unknown): Item[] {
  return Array.isArray(v) ? v.filter((x): x is Item => !!x && typeof x === "object" && !Array.isArray(x)) : [];
}

export function newItem(field: FormField): Item {
  const item: Item = { _id: ulid() };
  for (const child of activeFields(field.fields)) {
    if (child.default_value !== undefined && child.default_value !== null) item[child.key] = child.default_value;
  }
  return item;
}

export function RepeatableGroupField(p: FieldProps) {
  const { errors, answers } = useFormRuntime();
  const items = asItems(p.value);
  const max = p.field.validation?.max_items ?? 100;
  const min = p.field.validation?.min_items ?? null;
  const itemLabel = (p.field.settings?.item_label as string | undefined) ?? "Entry";
  const addLabel = (p.field.settings?.add_label as string | undefined) ?? `Add ${itemLabel.toLowerCase()}`;
  const duplicable = !!p.field.settings?.duplicable;
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const emit = (next: Item[]) => p.onChange(next.length ? next : null);
  const keyOf = (item: Item, index: number) => item._id ?? `index-${index}`;

  const updateItem = (index: number, key: string, value: unknown) => {
    const next = items.map((it, i) => {
      if (i !== index) return it;
      const copy: Item = { ...it, _id: it._id ?? ulid() };
      if (value === null || value === undefined) delete copy[key];
      else copy[key] = value;
      return copy;
    });
    emit(next);
  };

  const add = () => {
    const item = newItem(p.field);
    emit([...items, item]);
    // Focus the first input of the new card after it renders.
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`[data-item-id="${item._id}"] input, [data-item-id="${item._id}"] textarea, [data-item-id="${item._id}"] button[role=combobox]`);
      el?.focus();
    });
  };

  const duplicate = (index: number) => {
    const source = items[index]!;
    const copy: Item = { ...structuredClone(source), _id: ulid() };
    const next = [...items];
    next.splice(index + 1, 0, copy);
    emit(next);
  };

  const remove = (index: number) => emit(items.filter((_, i) => i !== index));

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = items.findIndex((it, i) => keyOf(it, i) === e.active.id);
    const to = items.findIndex((it, i) => keyOf(it, i) === e.over!.id);
    if (from < 0 || to < 0) return;
    emit(arrayMove(items, from, to).map((it) => ({ ...it, _id: it._id ?? ulid() })));
  };

  const childFields = activeFields(p.field.fields);

  return (
    <div className="space-y-3" id={items.length === 0 ? p.id : undefined} tabIndex={items.length === 0 ? -1 : undefined}>
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          No {itemLabel.toLowerCase()} added yet.
          {min ? ` At least ${min} ${min === 1 ? "is" : "are"} needed.` : null}
        </p>
      ) : null}

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={items.map(keyOf)} strategy={verticalListSortingStrategy}>
          <ol className="space-y-3">
            {items.map((item, index) => {
              const key = keyOf(item, index);
              const title = itemTitle(p.field, item, index);
              const isCollapsed = !!collapsed[key];
              const itemErrors = errors[`${p.path}.${index}`];
              const hasChildErrors = Object.keys(errors).some((k) => k.startsWith(`${p.path}.${index}.`));
              return (
                <SortableCard key={key} id={key} disabled={p.disabled || items.length < 2}>
                  {(handle) => (
                    <div data-item-id={item._id} className={cn("rounded-lg border bg-background", hasChildErrors && "border-destructive/60")}>
                      <div className="flex items-center gap-1 border-b px-2 py-1.5">
                        {!p.disabled && items.length > 1 ? handle(`Reorder ${title}`) : null}
                        <button
                          type="button"
                          className="flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-1 text-left text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                          aria-expanded={!isCollapsed}
                          onClick={() => setCollapsed((c) => ({ ...c, [key]: !isCollapsed }))}
                        >
                          <ChevronDownIcon className={cn("size-4 shrink-0 transition-transform", isCollapsed && "-rotate-90")} aria-hidden />
                          <span className="truncate">{title}</span>
                          {hasChildErrors ? <span className="shrink-0 text-xs font-normal text-destructive">Needs attention</span> : null}
                        </button>
                        {!p.disabled && duplicable && items.length < max ? (
                          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Duplicate ${title}`} onClick={() => duplicate(index)}>
                            <CopyIcon aria-hidden />
                          </Button>
                        ) : null}
                        {!p.disabled ? (
                          isEmptyValue(item) ? (
                            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${title}`} onClick={() => remove(index)}>
                              <Trash2Icon aria-hidden />
                            </Button>
                          ) : (
                            <ConfirmDialog
                              title={`Remove ${title}?`}
                              description="The answers in this entry will be removed."
                              destructive
                              confirmLabel="Remove"
                              onConfirm={() => remove(index)}
                              trigger={
                                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${title}`}>
                                  <Trash2Icon aria-hidden />
                                </Button>
                              }
                            />
                          )
                        ) : null}
                      </div>
                      {itemErrors?.length ? (
                        <p className="px-3 pt-2 text-sm text-destructive" role="alert">
                          {itemErrors[0]}
                        </p>
                      ) : null}
                      <div className={cn("p-3 sm:p-4", isCollapsed && "hidden")}>
                        <FieldList
                          fields={childFields}
                          values={item}
                          onFieldChange={(k, v) => updateItem(index, k, v)}
                          pathPrefix={`${p.path}.${index}.`}
                          fileKeyPrefix={`${p.fileKey}.`}
                          context={itemContext(answers, item)}
                          isDisabled={() => p.disabled}
                          advancedId={`${p.path}.${key}`}
                          dense
                        />
                      </div>
                    </div>
                  )}
                </SortableCard>
              );
            })}
          </ol>
        </SortableContext>
      </DndContext>

      {!p.disabled ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" onClick={add} disabled={items.length >= max} id={items.length ? p.id : undefined}>
            <PlusIcon aria-hidden />
            {addLabel}
          </Button>
          <span className="text-xs text-muted-foreground">
            {items.length >= max ? `Maximum of ${max} reached.` : min && items.length < min ? `At least ${min} required.` : null}
          </span>
        </div>
      ) : null}
    </div>
  );
}

function SortableCard({
  id,
  disabled,
  children,
}: {
  id: string;
  disabled: boolean;
  children: (handle: (label: string) => React.ReactNode) => React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  const style = { transform: CSS.Transform.toString(transform), transition };
  return (
    <li ref={setNodeRef} style={style} className={cn(isDragging && "relative z-10 opacity-80")}>
      {children((label) => (
        <button
          type="button"
          ref={setActivatorNodeRef}
          className="inline-flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          aria-label={label}
          {...attributes}
          {...listeners}
        >
          <GripVerticalIcon className="size-4" aria-hidden />
        </button>
      ))}
    </li>
  );
}
