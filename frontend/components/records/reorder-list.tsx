"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { toast } from "sonner";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { api, errorMessage } from "@/lib/api";
import type { EntityConfig, RecordRow } from "./types";

/** Drag-and-drop (mouse or keyboard: Space to lift, arrows to move, Space to drop) ordering. */
export function ReorderList({ config, clientId, onDone }: { config: EntityConfig; clientId: string; onDone: () => void }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["client", clientId, "records", config.slug, { reorder: true }],
    queryFn: () => api.get<{ data: RecordRow[]; meta: { total: number } }>(`/clients/${clientId}/records/${config.slug}`, { sort: "position", direction: "asc", per_page: 100 }),
  });
  const [order, setOrder] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  if (query.isLoading) return <SkeletonRows rows={5} />;
  if (query.error) return <QueryError error={query.error} onRetry={() => query.refetch()} />;

  const rows = query.data?.data ?? [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const ids = order ?? rows.map((r) => r.id);
  const truncated = (query.data?.meta.total ?? 0) > rows.length;

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = ids.indexOf(String(e.active.id));
    const to = ids.indexOf(String(e.over.id));
    setOrder(arrayMove(ids, from, to));
  };

  const save = async () => {
    setSaving(true);
    try {
      await api.post(`/clients/${clientId}/records/${config.slug}/reorder`, { ids });
      toast.success("Order saved.");
      await queryClient.invalidateQueries({ queryKey: ["client", clientId, "records", config.slug] });
      onDone();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Drag items, or focus a handle and press Space, then the arrow keys, then Space again to drop.
        {truncated ? " Only the first 100 records are shown." : ""}
      </p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ol className="space-y-1.5">
            {ids.map((id, i) => (
              <SortableRow key={id} id={id} index={i} label={byId.get(id) ? config.title(byId.get(id)!) : id} />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onDone} disabled={saving}>
          Cancel
        </Button>
        <Button onClick={save} disabled={saving || !order}>
          {saving ? <Spinner /> : null}
          Save order
        </Button>
      </div>
    </div>
  );
}

function SortableRow({ id, index, label }: { id: string; index: number; label: string }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center gap-3 rounded-md border bg-card px-3 py-2 text-sm ${isDragging ? "ring-2 ring-ring" : ""}`}
    >
      <button
        type="button"
        className="inline-flex size-7 cursor-grab items-center justify-center rounded text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        aria-label={`Move ${label}, position ${index + 1}`}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" aria-hidden />
      </button>
      <span className="w-6 text-xs text-muted-foreground tabular-nums">{index + 1}</span>
      <span className="truncate">{label}</span>
    </li>
  );
}
