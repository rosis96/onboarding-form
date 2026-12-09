"use client";

import { useState } from "react";
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FieldOption } from "@/lib/types";
import { cn } from "@/lib/utils";
import { arrayMove, newUid, slugify } from "./schema-utils";

function optionValue(label: string): string {
  return slugify(label).replace(/^f_/, "");
}

/** Add, remove, reorder (drag or keyboard) and edit value/label pairs for choice fields. */
export function OptionsEditor({
  idPrefix,
  options,
  readOnly,
  onChange,
}: {
  idPrefix: string;
  options: FieldOption[];
  readOnly: boolean;
  onChange: (o: FieldOption[]) => void;
}) {
  const [idState, setIds] = useState<string[]>(() => options.map(() => newUid()));
  // If the options were replaced from outside, fall back to fresh ids (derived, not synced in an effect).
  const ids = idState.length === options.length ? idState : options.map((_, i) => `opt-${i}`);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const update = (next: FieldOption[], nextIds: string[]) => {
    setIds(nextIds);
    onChange(next);
  };
  const values = options.map((o) => o.value.trim());

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = ids.indexOf(String(e.active.id));
    const to = ids.indexOf(String(e.over.id));
    if (from < 0 || to < 0) return;
    update(arrayMove(options, from, to), arrayMove(ids, from, to));
  };

  return (
    <div className="space-y-2">
      <div className="hidden grid-cols-[24px_1fr_1fr_28px] gap-2 px-1 text-xs text-muted-foreground sm:grid">
        <span />
        <span>Label</span>
        <span>Stored value</span>
        <span />
      </div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ol className="space-y-2">
            {options.map((opt, i) => (
              <OptionRow
                key={ids[i]}
                id={ids[i]}
                inputId={`${idPrefix}-opt-${i}`}
                option={opt}
                index={i}
                duplicate={opt.value.trim() !== "" && values.indexOf(opt.value.trim()) !== i}
                readOnly={readOnly}
                onChange={(o) => update(options.map((x, j) => (j === i ? o : x)), ids)}
                onRemove={() =>
                  update(
                    options.filter((_, j) => j !== i),
                    ids.filter((_, j) => j !== i),
                  )
                }
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      {options.length === 0 ? <p className="text-sm text-destructive">Add at least one option.</p> : null}
      {!readOnly ? (
        <Button
          type="button"
          size="xs"
          variant="outline"
          onClick={() => {
            const n = options.length + 1;
            let value = `option_${n}`;
            let k = n;
            while (values.includes(value)) value = `option_${++k}`;
            update([...options, { value, label: `Option ${k}` }], [...ids, newUid()]);
          }}
        >
          <Plus aria-hidden />
          Add option
        </Button>
      ) : null}
    </div>
  );
}

function OptionRow({
  id,
  inputId,
  option,
  index,
  duplicate,
  readOnly,
  onChange,
  onRemove,
}: {
  id: string;
  inputId: string;
  option: FieldOption;
  index: number;
  duplicate: boolean;
  readOnly: boolean;
  onChange: (o: FieldOption) => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled: readOnly });
  const valueMissing = option.value.trim() === "";
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("grid grid-cols-[24px_1fr_28px] items-start gap-2 sm:grid-cols-[24px_1fr_1fr_28px]", isDragging && "opacity-50")}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        disabled={readOnly}
        aria-label={`Reorder option ${option.label || index + 1}`}
        className="mt-1 flex size-6 cursor-grab items-center justify-center rounded text-muted-foreground hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-default"
      >
        <GripVertical className="size-3.5" aria-hidden />
      </button>
      <Input
        id={`${inputId}-label`}
        aria-label={`Option ${index + 1} label`}
        className="h-8"
        value={option.label}
        maxLength={255}
        disabled={readOnly}
        onChange={(e) => {
          const label = e.target.value;
          const auto = option.value === "" || option.value === optionValue(option.label);
          onChange({ label, value: auto ? optionValue(label) : option.value });
        }}
      />
      <div className="col-start-2 sm:col-start-auto">
        <Input
          id={`${inputId}-value`}
          aria-label={`Option ${index + 1} stored value`}
          className="h-8 font-mono text-xs"
          value={option.value}
          maxLength={255}
          disabled={readOnly}
          aria-invalid={valueMissing || duplicate}
          aria-describedby={valueMissing || duplicate ? `${inputId}-err` : undefined}
          onChange={(e) => onChange({ ...option, value: e.target.value })}
        />
        {valueMissing || duplicate ? (
          <p id={`${inputId}-err`} className="mt-1 text-xs text-destructive">
            {valueMissing ? "Enter a value." : "Duplicate value."}
          </p>
        ) : null}
      </div>
      {!readOnly ? (
        <Button type="button" variant="ghost" size="icon-sm" className="col-start-3 row-start-1 sm:col-start-auto sm:row-start-auto" aria-label={`Remove option ${option.label || index + 1}`} onClick={onRemove}>
          <Trash2 aria-hidden />
        </Button>
      ) : (
        <span />
      )}
    </li>
  );
}
