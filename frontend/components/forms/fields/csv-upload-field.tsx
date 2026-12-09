"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/api";
import type { CsvParseResult } from "@/lib/forms/public-types";
import { findField } from "@/lib/forms/schema-utils";
import type { FormField } from "@/lib/types";
import { useFormRuntime } from "../runtime";
import { FileRow, UploadZone, acceptedExtensions, checkFile } from "./file-fields";
import type { FieldProps } from "./types";

/**
 * Upload a CSV/XLSX, then `POST csv-parse` turns its rows into items of the target repeatable group.
 * The person confirms before existing entries are replaced.
 */
export function CsvUploadField(p: FieldProps) {
  const { adapter, answers, setValue, files, registerFile } = useFormRuntime();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<CsvParseResult | null>(null);
  const fileId = typeof p.value === "string" && p.value ? p.value : null;
  const targetKey = (p.field.settings?.target_group as string | undefined) ?? null;
  const schemaTarget = useTargetField(targetKey);
  const existing = targetKey && Array.isArray(answers[targetKey]) ? (answers[targetKey] as unknown[]) : [];
  const max = schemaTarget?.validation?.max_items ?? 200;
  const extensions = acceptedExtensions(p);

  const apply = (result: CsvParseResult, mode: "replace" | "append") => {
    if (!result.target_group) return;
    const next = mode === "replace" ? result.items : [...existing, ...result.items].slice(0, max);
    setValue(result.target_group, next.length ? next : null);
    const dropped = mode === "append" ? existing.length + result.items.length - next.length : 0;
    toast.success(
      `${result.items.length} ${result.items.length === 1 ? "row" : "rows"} imported into “${schemaTarget?.label ?? result.target_group}”.` +
        (result.skipped ? ` ${result.skipped} empty rows skipped.` : "") +
        (result.truncated || dropped > 0 ? ` The list is limited to ${max} entries.` : ""),
    );
    setPending(null);
  };

  const upload = async (chosen: File[]) => {
    const file = chosen[0];
    if (!file || !adapter.uploadFile || !adapter.parseCsv) return;
    const problem = checkFile(file, extensions, p.field.validation?.max_size_mb);
    if (problem) {
      toast.error(problem);
      return;
    }
    setBusy(true);
    try {
      const summary = await adapter.uploadFile(file, p.fileKey);
      registerFile(summary);
      p.onChange(summary.id);
      const result = await adapter.parseCsv(summary.id, p.field.key);
      if (!result.items.length) {
        toast.error("We could not find any rows matching the expected columns. Check the column headings and try again.");
      } else if (existing.length) {
        setPending(result);
      } else {
        apply(result, "replace");
      }
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const removeFile = async () => {
    if (!fileId) return;
    try {
      await adapter.deleteFile?.(fileId);
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
    p.onChange(null);
  };

  return (
    <div className="space-y-2">
      {fileId ? (
        <ul>
          <FileRow id={fileId} file={files[fileId]} disabled={p.disabled} onRemove={removeFile} />
        </ul>
      ) : null}
      {!p.disabled ? (
        <UploadZone
          id={p.id}
          multiple={false}
          extensions={extensions}
          maxMb={p.field.validation?.max_size_mb}
          disabled={p.disabled}
          busy={busy}
          invalid={p.invalid}
          describedBy={p.describedBy}
          onFiles={upload}
          label={fileId ? "Import another file" : "Upload spreadsheet"}
        />
      ) : null}
      {targetKey ? (
        <p className="text-xs text-muted-foreground">
          Rows are added to “{schemaTarget?.label ?? targetKey}” so you can review and edit them.
        </p>
      ) : null}

      <AlertDialog open={pending !== null} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace your existing entries?</AlertDialogTitle>
            <AlertDialogDescription>
              “{schemaTarget?.label ?? targetKey}” already has {existing.length} {existing.length === 1 ? "entry" : "entries"}. The file contains{" "}
              {pending?.items.length ?? 0} {pending?.items.length === 1 ? "row" : "rows"}. Replacing removes the current entries.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button type="button" variant="outline" onClick={() => pending && apply(pending, "append")}>
              Add to existing
            </Button>
            <Button type="button" variant="destructive" onClick={() => pending && apply(pending, "replace")}>
              Replace entries
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function useTargetField(key: string | null): FormField | null {
  const { schema } = useFormRuntime();
  return key ? (findField(schema, key)?.field ?? null) : null;
}
