"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { FileItem } from "@/components/clients/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { api, ApiError, errorMessage } from "@/lib/api";
import { humanize } from "@/lib/format";

/** Rename and recategorise a file. Render with `key={file.id}` so state resets per file. */
export function DocumentsEditDialog({
  clientId,
  file,
  categories,
  onClose,
}: {
  clientId: string;
  file: FileItem;
  categories: string[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(file.name);
  const [category, setCategory] = useState(file.category);
  const [nameError, setNameError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, string> = {};
      if (name.trim() !== file.name) body.display_name = name.trim();
      if (category !== file.category) body.category = category;
      return api.patch(`/clients/${clientId}/files/${file.id}`, body);
    },
    onSuccess: () => {
      toast.success("File updated");
      queryClient.invalidateQueries({ queryKey: ["client", clientId, "files"] });
      onClose();
    },
    onError: (e) => {
      const field = e instanceof ApiError ? e.field("display_name") : undefined;
      if (field) setNameError(field);
      else toast.error(errorMessage(e));
    },
  });

  const submit = () => {
    if (!name.trim()) {
      setNameError("Enter a file name.");
      return;
    }
    if (name.trim().length > 200) {
      setNameError("Keep the name under 200 characters.");
      return;
    }
    setNameError(null);
    if (name.trim() === file.name && category === file.category) {
      onClose();
      return;
    }
    save.mutate();
  };

  return (
    <Dialog open onOpenChange={(v) => !v && !save.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          noValidate
          className="space-y-4"
        >
          <DialogHeader>
            <DialogTitle>Edit file</DialogTitle>
            <DialogDescription>Original name: {file.original_name}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="file-name">Display name</Label>
            <Input
              id="file-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={!!nameError}
              aria-describedby={nameError ? "file-name-error" : undefined}
            />
            {nameError ? (
              <p id="file-name-error" role="alert" className="text-sm text-destructive">
                {nameError}
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="file-category">Category</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger id="file-category" className="w-full">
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
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? <Spinner /> : null}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
