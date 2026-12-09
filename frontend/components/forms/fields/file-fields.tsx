"use client";

import { useRef, useState } from "react";
import { ExternalLinkIcon, FileIcon, Trash2Icon, UploadIcon } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { errorMessage } from "@/lib/api";
import { formatBytes } from "@/lib/format";
import type { FileSummary } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useFormRuntime } from "../runtime";
import { strArray, type FieldProps } from "./types";

const IMAGE_DEFAULT = ["jpg", "jpeg", "png", "webp"];

export function acceptedExtensions(p: Pick<FieldProps, "field">): string[] {
  const accept = p.field.validation?.accept ?? [];
  if (accept.length) return accept.map((a) => a.replace(/^\./, "").toLowerCase());
  if (p.field.type === "image") return IMAGE_DEFAULT;
  if (p.field.type === "csv_upload") return ["csv", "xlsx"];
  return [];
}

export function checkFile(file: File, extensions: string[], maxMb: number | null | undefined): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (extensions.length && !extensions.includes(ext)) return `${file.name}: allowed file types are ${extensions.join(", ")}.`;
  if (maxMb && file.size > maxMb * 1024 * 1024) return `${file.name} is larger than ${maxMb} MB.`;
  return null;
}

const STATUS_TEXT: Record<FileSummary["status"], { label: string; className: string }> = {
  pending_scan: { label: "Scanning for viruses", className: "text-warning" },
  clean: { label: "Ready", className: "text-success" },
  quarantined: { label: "Blocked by the virus scan: remove it and upload a different file", className: "text-destructive" },
  scan_failed: { label: "Scan could not complete: our team will check it", className: "text-warning" },
};

export function FileRow({
  id,
  file,
  disabled,
  onRemove,
}: {
  id: string;
  file: FileSummary | undefined;
  disabled: boolean;
  onRemove: () => Promise<void>;
}) {
  const { adapter } = useFormRuntime();
  const [opening, setOpening] = useState(false);
  const status = file ? STATUS_TEXT[file.status] : null;
  const name = file?.original_name ?? file?.name ?? "Uploaded file";

  const open = async () => {
    if (!adapter.fileUrl) return;
    setOpening(true);
    try {
      const url = await adapter.fileUrl(id);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setOpening(false);
    }
  };

  return (
    <li className="flex items-center gap-3 rounded-lg border p-2.5">
      {file?.is_image && file.preview_url && file.status !== "quarantined" ? (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from the API
        <img src={file.preview_url} alt="" className="size-10 shrink-0 rounded-md border object-cover" />
      ) : (
        <div className="flex size-10 shrink-0 items-center justify-center rounded-md border bg-secondary">
          <FileIcon className="size-4 text-muted-foreground" aria-hidden />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{name}</p>
        <p className="text-xs text-muted-foreground">
          {file ? formatBytes(file.size) : null}
          {status ? (
            <>
              {file ? " · " : null}
              <span className={status.className}>{status.label}</span>
            </>
          ) : null}
        </p>
      </div>
      {file?.status !== "quarantined" && adapter.fileUrl ? (
        <Button type="button" variant="ghost" size="icon-sm" onClick={open} disabled={opening} aria-label={`Open ${name}`}>
          {opening ? <Spinner /> : <ExternalLinkIcon aria-hidden />}
        </Button>
      ) : null}
      {!disabled ? (
        <ConfirmDialog
          title="Remove this file?"
          description={`${name} will be removed from your answer.`}
          destructive
          confirmLabel="Remove"
          onConfirm={onRemove}
          trigger={
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${name}`}>
              <Trash2Icon aria-hidden />
            </Button>
          }
        />
      ) : null}
    </li>
  );
}

/** Drop zone + hidden input. Calls `onFiles` with the chosen files. */
export function UploadZone({
  id,
  multiple,
  extensions,
  maxMb,
  disabled,
  busy,
  describedBy,
  invalid,
  onFiles,
  label,
}: {
  id: string;
  multiple: boolean;
  extensions: string[];
  maxMb?: number | null;
  disabled: boolean;
  busy: boolean;
  describedBy?: string;
  invalid?: boolean;
  onFiles: (files: File[]) => void;
  label: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-2 rounded-lg border border-dashed p-4 text-center sm:flex-row sm:text-left",
        over && "border-foreground/50 bg-secondary",
        invalid && "border-destructive",
      )}
      onDragOver={(e) => {
        if (disabled) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (!disabled && e.dataTransfer.files.length) onFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <input
        ref={inputRef}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        multiple={multiple}
        accept={extensions.length ? extensions.map((e) => `.${e}`).join(",") : undefined}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
      <Button
        id={id}
        type="button"
        variant="outline"
        disabled={disabled || busy}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        onClick={() => inputRef.current?.click()}
      >
        {busy ? <Spinner /> : <UploadIcon aria-hidden />}
        {busy ? "Uploading…" : label}
      </Button>
      <p className="text-xs text-muted-foreground">
        {extensions.length ? `${extensions.map((e) => e.toUpperCase()).join(", ")}` : "Any document"}
        {maxMb ? ` · up to ${maxMb} MB` : null}
        <span className="hidden sm:inline"> · or drag and drop</span>
      </p>
    </div>
  );
}

/** file / image: value is one file id. files: value is an array of file ids. */
export function FileField(p: FieldProps) {
  const { adapter, files, registerFile } = useFormRuntime();
  const multiple = p.field.type === "files";
  const ids = multiple ? strArray(p.value) : typeof p.value === "string" && p.value ? [p.value] : [];
  const maxFiles = multiple ? (p.field.validation?.max_files ?? 20) : 1;
  const extensions = acceptedExtensions(p);
  const maxMb = p.field.validation?.max_size_mb ?? null;
  const [busy, setBusy] = useState(false);

  const upload = async (chosen: File[]) => {
    if (!adapter.uploadFile) return;
    const room = multiple ? maxFiles - ids.length : 1;
    if (room <= 0) {
      toast.error(`You can upload at most ${maxFiles} files here.`);
      return;
    }
    const list = chosen.slice(0, room);
    if (chosen.length > room) toast.error(`Only ${room} more file${room === 1 ? "" : "s"} can be added here.`);
    setBusy(true);
    const added: string[] = [];
    for (const f of list) {
      const problem = checkFile(f, extensions, maxMb);
      if (problem) {
        toast.error(problem);
        continue;
      }
      try {
        const summary = await adapter.uploadFile(f, p.fileKey);
        registerFile(summary);
        added.push(summary.id);
      } catch (e) {
        toast.error(`${f.name}: ${errorMessage(e)}`);
      }
    }
    setBusy(false);
    if (!added.length) return;
    p.onChange(multiple ? [...ids, ...added] : added[0]);
  };

  const remove = async (id: string) => {
    try {
      await adapter.deleteFile?.(id);
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
    const next = ids.filter((x) => x !== id);
    p.onChange(multiple ? (next.length ? next : null) : null);
    toast.success("File removed");
  };

  return (
    <div className="space-y-2">
      {ids.length ? (
        <ul className="space-y-2" aria-label={`${p.field.label}: uploaded files`}>
          {ids.map((id) => (
            <FileRow key={id} id={id} file={files[id]} disabled={p.disabled} onRemove={() => remove(id)} />
          ))}
        </ul>
      ) : null}
      {!p.disabled && ids.length < maxFiles ? (
        <UploadZone
          id={p.id}
          multiple={multiple}
          extensions={extensions}
          maxMb={maxMb}
          disabled={p.disabled}
          busy={busy}
          invalid={p.invalid}
          describedBy={p.describedBy}
          onFiles={upload}
          label={ids.length ? (multiple ? "Add more files" : "Replace file") : p.field.type === "image" ? "Upload image" : multiple ? "Upload files" : "Upload file"}
        />
      ) : null}
      {p.disabled && ids.length === 0 ? <p className="text-sm text-muted-foreground">No files uploaded.</p> : null}
      {multiple && ids.length ? (
        <p className="text-xs text-muted-foreground">
          {ids.length} of {maxFiles} files
        </p>
      ) : null}
    </div>
  );
}
