"use client";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatDateTime } from "@/lib/format";
import { ApprovalActions, ApprovalBadge } from "./approval";
import { RecordForm } from "./record-form";
import { RecordMetaLine } from "./record-meta";
import type { EntityConfig, RecordRow } from "./types";

export type SheetState = { mode: "create" } | { mode: "edit"; record: RecordRow } | null;

export function RecordSheet({
  config,
  clientId,
  state,
  onStateChange,
  canManage,
}: {
  config: EntityConfig;
  clientId: string;
  state: SheetState;
  onStateChange: (s: SheetState) => void;
  canManage: boolean;
}) {
  const record = state?.mode === "edit" ? state.record : null;
  const trashed = !!record?.deleted_at;
  return (
    <Sheet open={!!state} onOpenChange={(o) => !o && onStateChange(null)}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader className="border-b">
          <SheetTitle>{record ? config.title(record) || config.label : `New ${config.label.toLowerCase()}`}</SheetTitle>
          <SheetDescription>{record ? `Last updated ${formatDateTime(record.updated_at)}` : `Add a ${config.label.toLowerCase()} for this client.`}</SheetDescription>
          {record ? (
            <div className="space-y-3 pt-2">
              <RecordMetaLine record={record} />
              {config.approval ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm">
                    <span className="text-muted-foreground">Approval:</span>
                    <ApprovalBadge status={record.approval_status} />
                    {record.approved_at ? <span className="text-xs text-muted-foreground">on {formatDateTime(record.approved_at)}</span> : null}
                  </div>
                  {!trashed ? (
                    <ApprovalActions config={config} clientId={clientId} record={record} canManage={canManage} onChanged={(r) => onStateChange({ mode: "edit", record: r })} />
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </SheetHeader>
        <div className="px-4">
          {trashed ? (
            <p className="mb-4 text-sm text-muted-foreground">This record is deleted. Restore it to make changes.</p>
          ) : null}
          {state ? (
            <RecordForm
              key={record ? `${record.id}-${record.updated_at}-${record.approval_status}` : "new"}
              config={config}
              clientId={clientId}
              record={record}
              canManage={canManage && !trashed}
              onCancel={() => onStateChange(null)}
              onSaved={(r) => onStateChange({ mode: "edit", record: r })}
            />
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
