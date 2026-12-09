"use client";

import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { fromLocalInput, isConflict, NOTE_DEPARTMENTS, NOTE_TYPES, toLocalInput, toServerTimestamp } from "@/components/clients/notes-shared";
import type { InternalNote } from "@/components/clients/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api, applyFieldErrors, errorMessage } from "@/lib/api";
import { humanize } from "@/lib/format";

const schema = z.object({
  title: z.string().trim().max(255, "Keep the title under 255 characters."),
  body: z.string().trim().min(1, "Write the note.").max(20000, "The note is too long."),
  department: z.string(),
  type: z.string(),
  is_pinned: z.boolean(),
  is_task: z.boolean(),
  due_at: z.string(),
  related_section: z.string().trim().max(100, "Keep this under 100 characters."),
});
type Values = z.infer<typeof schema>;

const NONE = "none";

export function NoteFormDialog({
  clientId,
  note,
  open,
  onOpenChange,
}: {
  clientId: string;
  note: InternalNote | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
        {open ? <NoteForm key={note?.id ?? "new"} clientId={clientId} note={note} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function NoteForm({ clientId, note, onDone }: { clientId: string; note: InternalNote | null; onDone: () => void }) {
  const queryClient = useQueryClient();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: note?.title ?? "",
      body: note?.body ?? "",
      department: note?.department ?? NONE,
      type: note?.type ?? "observation",
      is_pinned: note?.is_pinned ?? false,
      is_task: note?.is_task ?? false,
      due_at: toLocalInput(note?.due_at),
      related_section: note?.related_section ?? "",
    },
  });
  const isTask = useWatch({ control: form.control, name: "is_task" });
  const errors = form.formState.errors;

  const mutation = useMutation({
    mutationFn: (values: Values) => {
      const body = {
        title: values.title || null,
        body: values.body,
        department: values.department === NONE ? null : values.department,
        type: values.type,
        is_pinned: values.is_pinned,
        is_task: values.is_task,
        due_at: values.is_task ? fromLocalInput(values.due_at) : null,
        related_section: values.related_section || null,
      };
      return note
        ? api.patch(`/clients/${clientId}/records/notes/${note.id}`, { ...body, updated_at: toServerTimestamp(note.updated_at) })
        : api.post(`/clients/${clientId}/records/notes`, body);
    },
    onSuccess: () => {
      toast.success(note ? "Note updated" : "Note added");
      queryClient.invalidateQueries({ queryKey: ["client", clientId, "records", "notes"] });
      onDone();
    },
    onError: (e) => {
      if (isConflict(e)) {
        toast.error("This note was changed by someone else. The list has been reloaded; reopen the note to edit the latest version.");
        queryClient.invalidateQueries({ queryKey: ["client", clientId, "records", "notes"] });
        onDone();
        return;
      }
      if (!applyFieldErrors(e, form.setError)) toast.error(errorMessage(e));
    },
  });

  return (
    <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} noValidate>
      <DialogHeader className="mb-4">
        <DialogTitle>{note ? "Edit note" : "New internal note"}</DialogTitle>
        <DialogDescription>Internal notes are only visible to your team, never to the client.</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field data-invalid={!!errors.title}>
          <FieldLabel htmlFor="note-title">Title (optional)</FieldLabel>
          <Input id="note-title" aria-invalid={!!errors.title} aria-describedby={errors.title ? "note-title-error" : undefined} {...form.register("title")} />
          <FieldError id="note-title-error" errors={[errors.title]} />
        </Field>
        <Field data-invalid={!!errors.body}>
          <FieldLabel htmlFor="note-body">Note</FieldLabel>
          <Textarea
            id="note-body"
            rows={6}
            aria-invalid={!!errors.body}
            aria-describedby={errors.body ? "note-body-error" : undefined}
            {...form.register("body")}
          />
          <FieldError id="note-body-error" errors={[errors.body]} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="note-type">Type</FieldLabel>
            <Controller
              control={form.control}
              name="type"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="note-type" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {NOTE_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {humanize(t)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="note-department">Department</FieldLabel>
            <Controller
              control={form.control}
              name="department"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="note-department" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>No department</SelectItem>
                    {NOTE_DEPARTMENTS.map((d) => (
                      <SelectItem key={d} value={d}>
                        {humanize(d)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
        </div>
        <Field data-invalid={!!errors.related_section}>
          <FieldLabel htmlFor="note-section">Related section (optional)</FieldLabel>
          <Input
            id="note-section"
            placeholder="e.g. senders"
            aria-invalid={!!errors.related_section}
            aria-describedby={errors.related_section ? "note-section-error" : undefined}
            {...form.register("related_section")}
          />
          <FieldError id="note-section-error" errors={[errors.related_section]} />
        </Field>
        <Controller
          control={form.control}
          name="is_pinned"
          render={({ field }) => (
            <Field orientation="horizontal">
              <Switch id="note-pinned" checked={field.value} onCheckedChange={field.onChange} />
              <FieldLabel htmlFor="note-pinned">Pin to the top</FieldLabel>
            </Field>
          )}
        />
        <Controller
          control={form.control}
          name="is_task"
          render={({ field }) => (
            <Field orientation="horizontal">
              <Switch id="note-task" checked={field.value} onCheckedChange={field.onChange} />
              <FieldLabel htmlFor="note-task">Follow-up task</FieldLabel>
            </Field>
          )}
        />
        {isTask ? (
          <Field>
            <FieldLabel htmlFor="note-due">Due</FieldLabel>
            <Input id="note-due" type="datetime-local" {...form.register("due_at")} />
            <FieldDescription>Optional. Shown in your local time.</FieldDescription>
          </Field>
        ) : null}
      </FieldGroup>
      <DialogFooter className="mt-6">
        <Button type="button" variant="outline" onClick={onDone} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? <Spinner /> : null}
          {note ? "Save changes" : "Add note"}
        </Button>
      </DialogFooter>
    </form>
  );
}
