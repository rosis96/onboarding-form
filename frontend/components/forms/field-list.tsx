"use client";

import { ChevronDownIcon } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { activeFields, isFieldVisible } from "@/lib/forms/schema-utils";
import type { Answers, FormField } from "@/lib/types";
import { cn } from "@/lib/utils";
import { FieldRenderer } from "./field-renderer";
import { useFormRuntime } from "./runtime";

/**
 * Renders a list of fields with conditional visibility and a "Show more" area for `visibility: advanced`.
 * Used for sections (values = top-level answers) and for repeatable items (values = the item).
 */
export function FieldList({
  fields,
  values,
  onFieldChange,
  pathPrefix,
  fileKeyPrefix,
  context,
  isDisabled,
  advancedId,
  dense,
}: {
  fields: FormField[];
  values: Answers;
  onFieldChange: (key: string, value: unknown) => void;
  pathPrefix: string;
  fileKeyPrefix: string;
  context: Answers;
  isDisabled: (field: FormField) => boolean;
  advancedId: string;
  dense?: boolean;
}) {
  const { advancedOpen, setAdvancedOpen } = useFormRuntime();
  const visible = activeFields(fields).filter((f) => isFieldVisible(f, context));
  const standard = visible.filter((f) => f.visibility !== "advanced");
  const advanced = visible.filter((f) => f.visibility === "advanced");
  const open = !!advancedOpen[advancedId];

  const render = (f: FormField) => (
    <FieldRenderer
      key={f.uid ?? f.key}
      field={f}
      value={values[f.key]}
      onChange={(v) => onFieldChange(f.key, v)}
      path={`${pathPrefix}${f.key}`}
      fileKey={`${fileKeyPrefix}${f.key}`}
      context={context}
      disabled={isDisabled(f)}
    />
  );

  const gap = dense ? "space-y-5" : "space-y-7";

  return (
    <div className={gap}>
      {standard.map(render)}
      {advanced.length ? (
        <Collapsible open={open} onOpenChange={(o) => setAdvancedOpen(advancedId, o)}>
          <CollapsibleTrigger
            className="inline-flex min-h-8 items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <ChevronDownIcon className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
            {open ? "Show less" : `Show more (${advanced.length} more ${advanced.length === 1 ? "question" : "questions"})`}
          </CollapsibleTrigger>
          <CollapsibleContent className={cn("mt-5 border-l-2 pl-4", gap)}>{advanced.map(render)}</CollapsibleContent>
        </Collapsible>
      ) : null}
    </div>
  );
}
