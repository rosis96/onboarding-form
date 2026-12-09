"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { api, errorMessage } from "@/lib/api";
import { formatBytes, humanize } from "@/lib/format";

const MAX_FILES = 20;

export function DocumentsUploadDialog({ clientId, categories }: { clientId: string; categories: string[] }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [category, setCategory] = useState("general");
  const [inputKey, setInputKey] = useState(0);

  const reset = () => {
    setFiles([]);
    setCategory("general");
    setInputKey((k) => k + 1);
  };

  const upload = useMutation({
    mutationFn: () => {
      const fd = new FormData();
      files.forEach((f) => fd.append("files[]", f));
      fd.append("category", category);
      return api.post<{ data: unknown[] }>(`/clients/${clientId}/files`, fd);
    },
    onSuccess: (res) => {
      toast.success(`${res.data.length} file${res.data.length === 1 ? "" : "s"} uploaded. Malware scanning runs before download is allowed.`);
      queryClient.invalidateQueries({ queryKey: ["client", clientId, "files"] });
      reset();
      setOpen(false);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const tooMany = files.length > MAX_FILES;

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (upload.isPending) return;
        setOpen(v);
        if (!v) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <Upload aria-hidden />
          Upload files
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Upload files</DialogTitle>
          <DialogDescription>Up to {MAX_FILES} files at once. Files are scanned for malware before they can be downloaded.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="upload-files">Files</Label>
            <Input
              key={inputKey}
              id="upload-files"
              type="file"
              multiple
              aria-invalid={tooMany}
              aria-describedby={tooMany ? "upload-files-error" : undefined}
              onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
            />
            {tooMany ? (
              <p id="upload-files-error" role="alert" className="text-sm text-destructive">
                Choose at most {MAX_FILES} files.
              </p>
            ) : null}
          </div>
          {files.length > 0 ? (
            <ul className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2 text-sm">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2">
                  <span className="truncate">{f.name}</span>
                  <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                    {formatBytes(f.size)}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Remove ${f.name}`}
                      onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                    >
                      <X aria-hidden />
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="upload-category">Category</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger id="upload-category" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {categories.map((c) => (
                  <SelectItem key={c} value={c}>
                    {humanize(c)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={upload.isPending}>
            Cancel
          </Button>
          <Button onClick={() => upload.mutate()} disabled={files.length === 0 || tooMany || upload.isPending}>
            {upload.isPending ? <Spinner /> : null}
            Upload {files.length > 0 ? files.length : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
