"use client";

import { useState } from "react";
import { ChevronDown, TriangleAlert } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { FormSchema } from "@/lib/types";
import { cn } from "@/lib/utils";
import { findField, type Issue } from "./schema-utils";

/** Lists local and server validation problems; each entry jumps to the offending section or field. */
export function IssuesPanel({ issues, schema, onSelect }: { issues: Issue[]; schema: FormSchema; onSelect: (issue: Issue) => void }) {
  const [open, setOpen] = useState(true);
  if (issues.length === 0) return null;
  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.length - errors;

  const where = (issue: Issue) => {
    const section = schema.sections.find((s) => s.uid === issue.sectionUid);
    const field = issue.fieldUid ? findField(schema, issue.fieldUid)?.field : null;
    return [section?.title, field?.label].filter(Boolean).join(" › ") || "Form";
  };

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className={cn("rounded-lg border", errors ? "border-destructive/30 bg-destructive/5" : "border-warning/30 bg-warning/5")}
    >
      <CollapsibleTrigger className="flex w-full items-center gap-2 rounded-lg px-4 py-2.5 text-left text-sm font-medium focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
        <TriangleAlert className={cn("size-4", errors ? "text-destructive" : "text-warning")} aria-hidden />
        {errors ? `${errors} problem${errors === 1 ? "" : "s"} prevent saving` : null}
        {errors && warnings ? " · " : null}
        {warnings ? `${warnings} warning${warnings === 1 ? "" : "s"}` : null}
        <ChevronDown className={cn("ml-auto size-4 transition-transform", open && "rotate-180")} aria-hidden />
        <span className="sr-only">{open ? "Hide" : "Show"} details</span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="max-h-48 space-y-1 overflow-y-auto px-4 pb-3 text-sm">
          {issues.map((issue, i) => (
            <li key={`${issue.source}-${i}`}>
              <button
                type="button"
                onClick={() => onSelect(issue)}
                className="w-full rounded px-1 py-0.5 text-left hover:bg-background focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <span className={cn("mr-2 text-xs font-medium uppercase", issue.severity === "error" ? "text-destructive" : "text-warning")}>
                  {issue.severity === "error" ? "Error" : "Warning"}
                </span>
                <span className="text-muted-foreground">{where(issue)}:</span> {issue.message}
                {issue.source === "server" ? <span className="ml-1 text-xs text-muted-foreground">(server)</span> : null}
              </button>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}
