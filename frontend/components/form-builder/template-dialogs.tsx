"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError, errorMessage, type Envelope } from "@/lib/api";
import type { FormKind } from "@/lib/types";
import type { TemplateDetail, TemplateSummary } from "./types";

type Errors = Record<string, string | undefined>;

function serverErrors(e: unknown): Errors {
  if (!(e instanceof ApiError)) return {};
  return Object.fromEntries(Object.entries(e.errors).map(([k, v]) => [k, v[0]]));
}

export function CreateTemplateDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<FormKind>("onboarding");
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<Errors>({});

  const mutation = useMutation({
    mutationFn: () =>
      api.post<Envelope<TemplateDetail>>("/form-templates", { name: name.trim(), kind, description: description.trim() || null }),
    onSuccess: (res) => {
      toast.success("Template created");
      void queryClient.invalidateQueries({ queryKey: ["form-templates"] });
      onOpenChange(false);
      router.push(`/admin/form-builder/${res.data.id}`);
    },
    onError: (e) => {
      setErrors(serverErrors(e));
      toast.error(errorMessage(e));
    },
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrors({ name: "Enter a template name." });
      return;
    }
    setErrors({});
    mutation.mutate();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) {
          setName("");
          setDescription("");
          setErrors({});
        }
        onOpenChange(v);
      }}
    >
      <DialogContent>
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>Create form template</DialogTitle>
            <DialogDescription>The template starts as an unpublished draft with one section.</DialogDescription>
          </DialogHeader>
          <FieldGroup className="py-4">
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="tpl-name">Name</FieldLabel>
              <Input
                id="tpl-name"
                value={name}
                maxLength={255}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={!!errors.name}
                aria-describedby={errors.name ? "tpl-name-error" : undefined}
                autoFocus
              />
              {errors.name ? <FieldError id="tpl-name-error">{errors.name}</FieldError> : null}
            </Field>
            <Field data-invalid={!!errors.kind}>
              <FieldLabel htmlFor="tpl-kind">Form kind</FieldLabel>
              <Select value={kind} onValueChange={(v) => setKind(v as FormKind)}>
                <SelectTrigger id="tpl-kind" className="w-full" aria-invalid={!!errors.kind}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="onboarding">Onboarding</SelectItem>
                  <SelectItem value="infrastructure">Infrastructure</SelectItem>
                </SelectContent>
              </Select>
              {errors.kind ? <FieldError>{errors.kind}</FieldError> : null}
            </Field>
            <Field data-invalid={!!errors.description}>
              <FieldLabel htmlFor="tpl-description">Description (optional)</FieldLabel>
              <Textarea
                id="tpl-description"
                value={description}
                maxLength={2000}
                onChange={(e) => setDescription(e.target.value)}
                aria-invalid={!!errors.description}
              />
              <FieldDescription>Plain text, for administrators only.</FieldDescription>
              {errors.description ? <FieldError>{errors.description}</FieldError> : null}
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? <Spinner /> : null}
              Create template
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DuplicateTemplateDialog({
  template,
  onOpenChange,
}: {
  template: TemplateSummary | null;
  onOpenChange: (v: boolean) => void;
}) {
  return (
    <Dialog open={!!template} onOpenChange={onOpenChange}>
      <DialogContent>{template ? <DuplicateForm key={template.id} template={template} onDone={() => onOpenChange(false)} /> : null}</DialogContent>
    </Dialog>
  );
}

function DuplicateForm({ template, onDone }: { template: TemplateSummary; onDone: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [name, setName] = useState(`Copy of ${template.name}`.slice(0, 255));
  const [error, setError] = useState<string | undefined>();
  const mutation = useMutation({
    mutationFn: () => api.post<Envelope<TemplateDetail>>(`/form-templates/${template.id}/duplicate`, { name: name.trim() }),
    onSuccess: (res) => {
      toast.success("Template duplicated");
      void queryClient.invalidateQueries({ queryKey: ["form-templates"] });
      onDone();
      router.push(`/admin/form-builder/${res.data.id}`);
    },
    onError: (e) => {
      setError(serverErrors(e).name);
      toast.error(errorMessage(e));
    },
  });
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return setError("Enter a name for the copy.");
        mutation.mutate();
      }}
    >
      <DialogHeader>
        <DialogTitle>Duplicate template</DialogTitle>
        <DialogDescription>
          Copies the latest draft (or the published version) of “{template.name}” into a new unpublished template.
        </DialogDescription>
      </DialogHeader>
      <Field className="py-4" data-invalid={!!error}>
        <FieldLabel htmlFor="dup-name">Name of the copy</FieldLabel>
        <Input
          id="dup-name"
          value={name}
          maxLength={255}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={!!error}
          aria-describedby={error ? "dup-name-error" : undefined}
          autoFocus
        />
        {error ? <FieldError id="dup-name-error">{error}</FieldError> : null}
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? <Spinner /> : null}
          Duplicate
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Name, description, default flag and archive status (PATCH /form-templates/{id}). */
export function TemplateSettingsDialog({
  template,
  open,
  onOpenChange,
}: {
  template: TemplateSummary;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>{open ? <SettingsForm template={template} onDone={() => onOpenChange(false)} /> : null}</DialogContent>
    </Dialog>
  );
}

function SettingsForm({ template, onDone }: { template: TemplateSummary; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(template.name);
  const [description, setDescription] = useState(template.description ?? "");
  const [isDefault, setIsDefault] = useState(template.is_default);
  const [archived, setArchived] = useState(template.status === "archived");
  const [errors, setErrors] = useState<Errors>({});

  const mutation = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = { name: name.trim(), description: description.trim() || null };
      if (isDefault !== template.is_default) body.is_default = isDefault;
      if (archived !== (template.status === "archived")) body.status = archived ? "archived" : "active";
      return api.patch<Envelope<TemplateDetail>>(`/form-templates/${template.id}`, body);
    },
    onSuccess: (res) => {
      toast.success("Template settings saved");
      queryClient.setQueryData<TemplateDetail>(["form-template", template.id], (old) => (old ? { ...old, ...res.data } : res.data));
      void queryClient.invalidateQueries({ queryKey: ["form-templates"] });
      onDone();
    },
    onError: (e) => {
      setErrors(serverErrors(e));
      toast.error(errorMessage(e));
    },
  });

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return setErrors({ name: "Enter a template name." });
        mutation.mutate();
      }}
    >
      <DialogHeader>
        <DialogTitle>Template settings</DialogTitle>
        <DialogDescription>These settings apply immediately and are not versioned.</DialogDescription>
      </DialogHeader>
      <FieldGroup className="py-4">
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="set-name">Name</FieldLabel>
          <Input id="set-name" value={name} maxLength={255} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} />
          {errors.name ? <FieldError>{errors.name}</FieldError> : null}
        </Field>
        <Field>
          <FieldLabel htmlFor="set-description">Description</FieldLabel>
          <Textarea id="set-description" value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field orientation="horizontal">
          <Switch
            id="set-default"
            checked={isDefault}
            onCheckedChange={setIsDefault}
            disabled={!template.published_version || template.is_default}
          />
          <FieldLabel htmlFor="set-default" className="font-normal">
            Default {template.kind} template for new clients
          </FieldLabel>
        </Field>
        {!template.published_version ? (
          <FieldDescription>Publish the template before making it the default.</FieldDescription>
        ) : template.is_default ? (
          <FieldDescription>To change the default, make another template the default.</FieldDescription>
        ) : null}
        <Field orientation="horizontal">
          <Switch id="set-archived" checked={archived} onCheckedChange={setArchived} disabled={template.is_default && !archived} />
          <FieldLabel htmlFor="set-archived" className="font-normal">
            Archived
          </FieldLabel>
        </Field>
        {template.is_default ? <FieldDescription>The default template cannot be archived.</FieldDescription> : null}
        {errors.status ? <FieldError>{errors.status}</FieldError> : null}
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? <Spinner /> : null}
          Save settings
        </Button>
      </DialogFooter>
    </form>
  );
}
