"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";

export function PublishDialog({
  open,
  onOpenChange,
  nextVersion,
  instancesCount,
  warnings,
  onPublish,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  nextVersion: number;
  instancesCount: number;
  warnings: number;
  onPublish: (notes: string) => Promise<void>;
}) {
  const [notes, setNotes] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (pending) return;
        if (!v) setNotes("");
        onOpenChange(v);
      }}
    >
      <DialogContent>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setPending(true);
            try {
              await onPublish(notes);
              setNotes("");
              onOpenChange(false);
            } catch {
              // the editor surfaces the error
            } finally {
              setPending(false);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>Publish version {nextVersion}?</DialogTitle>
            <DialogDescription>
              Publishing freezes this draft as an immutable version. New client forms use it; the {instancesCount} existing client form
              {instancesCount === 1 ? "" : "s"} stay on their current version until an administrator migrates them.
            </DialogDescription>
          </DialogHeader>
          {warnings ? (
            <p className="mt-3 rounded-md border border-warning/30 bg-warning/5 p-3 text-sm text-warning">
              The draft has {warnings} warning{warnings === 1 ? "" : "s"}. Review them before publishing.
            </p>
          ) : null}
          <Field className="py-4">
            <FieldLabel htmlFor="publish-notes">Change note (optional)</FieldLabel>
            <Textarea id="publish-notes" rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
            <FieldDescription>Shown in the version history.</FieldDescription>
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Spinner /> : null}
              Publish
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
