import { PenLine } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { humanize } from "@/lib/format";
import type { RecordRow } from "./types";

/** "Client" for records projected from the client form, "Admin" for internally created ones. */
export function SourceBadge({ source }: { source?: string | null }) {
  if (!source) return <span className="text-muted-foreground">—</span>;
  const fromClient = source === "form" || source.startsWith("client");
  return (
    <Badge variant="outline" className="font-normal">
      {fromClient ? "Client" : source === "admin" ? "Admin" : humanize(source)}
    </Badge>
  );
}

export function OverriddenMarker({ fields }: { fields?: string[] | null }) {
  if (!fields?.length) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded text-xs text-info focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          onClick={(e) => e.stopPropagation()}
        >
          <PenLine className="size-3" aria-hidden />
          Overridden ({fields.length})
        </button>
      </TooltipTrigger>
      <TooltipContent>Edited by an admin; client resubmissions will not replace: {fields.map(humanize).join(", ")}</TooltipContent>
    </Tooltip>
  );
}

export function RecordMetaLine({ record }: { record: RecordRow }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span>Source:</span>
      <SourceBadge source={record.source} />
      <OverriddenMarker fields={record.overridden_fields} />
    </div>
  );
}
