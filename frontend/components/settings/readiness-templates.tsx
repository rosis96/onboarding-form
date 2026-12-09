"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ListChecks, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError, SkeletonRows } from "@/components/app/query-state";
import { ALL, DEPARTMENTS } from "@/components/dashboard/shared";
import { api, ApiError, errorMessage } from "@/lib/api";
import { humanize } from "@/lib/format";

type TemplateItem = {
  id: string;
  readiness_checklist_template_id: string;
  key: string;
  label: string;
  description: string | null;
  department: string | null;
  is_blocking: boolean;
  rule: string;
  position: number;
};
type ReadinessTemplate = { id: string; name: string; description: string | null; is_default: boolean; items: TemplateItem[] };

const key = ["readiness-templates"];

export function ReadinessTemplates() {
  const query = useQuery({ queryKey: key, queryFn: async () => (await api.get<{ data: ReadinessTemplate[] }>("/readiness-templates")).data });
  const [editing, setEditing] = useState<TemplateItem | null>(null);

  if (query.isError) return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  if (!query.data) return <SkeletonRows rows={6} />;
  if (query.data.length === 0) return <EmptyState icon={ListChecks} title="No readiness templates" description="Readiness templates are created by the system seeder." />;

  return (
    <div className="space-y-4">
      {query.data.map((t) => (
        <Card key={t.id}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              {t.name}
              {t.is_default ? (
                <Badge variant="outline" className="font-normal">
                  Default
                </Badge>
              ) : null}
            </CardTitle>
            <CardDescription>
              {t.description || "Checklist applied to new clients."} Changes apply to clients created afterwards.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {t.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">No items.</p>
            ) : (
              <ul className="divide-y rounded-md border">
                {t.items.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{item.label}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.department ? humanize(item.department) : "No department"} · {item.rule === "manual" ? "Manual check" : `Automatic: ${humanize(item.rule)}`}
                        {item.description ? ` · ${item.description}` : ""}
                      </p>
                    </div>
                    {item.is_blocking ? (
                      <Badge variant="outline" className="border-warning/30 bg-warning/10 font-normal text-warning">
                        Blocking
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="font-normal text-muted-foreground">
                        Non-blocking
                      </Badge>
                    )}
                    <Button variant="ghost" size="icon-sm" aria-label={`Edit ${item.label}`} onClick={() => setEditing(item)}>
                      <Pencil />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ))}
      {editing ? <ItemDialog key={editing.id} item={editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

function ItemDialog({ item, onClose }: { item: TemplateItem; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [label, setLabel] = useState(item.label);
  const [department, setDepartment] = useState(item.department ?? ALL);
  const [blocking, setBlocking] = useState(item.is_blocking);
  const [description, setDescription] = useState(item.description ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.patch(`/readiness-templates/${item.readiness_checklist_template_id}/items/${item.id}`, {
        label: label.trim(),
        department: department === ALL ? null : department,
        is_blocking: blocking,
        description: description.trim() || null,
      });
      toast.success("Checklist item updated.");
      queryClient.invalidateQueries({ queryKey: key });
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? (Object.values(err.errors)[0]?.[0] ?? err.message) : errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent>
        <form onSubmit={save} noValidate className="space-y-4">
          <DialogHeader>
            <DialogTitle>Edit checklist item</DialogTitle>
            <DialogDescription>
              Key <code>{item.key}</code>
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="ri-label">Label</FieldLabel>
              <Input id="ri-label" value={label} maxLength={255} required onChange={(e) => setLabel(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="ri-dept">Department</FieldLabel>
              <Select value={department} onValueChange={setDepartment}>
                <SelectTrigger id="ri-dept" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>None</SelectItem>
                  {DEPARTMENTS.map((d) => (
                    <SelectItem key={d.value} value={d.value}>
                      {d.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field orientation="horizontal">
              <Switch id="ri-blocking" checked={blocking} onCheckedChange={setBlocking} aria-describedby="ri-blocking-desc" />
              <div>
                <FieldLabel htmlFor="ri-blocking" className="font-normal">
                  Blocks launch
                </FieldLabel>
                <FieldDescription id="ri-blocking-desc" className="text-xs">
                  Blocking items must be complete before a client is ready for launch.
                </FieldDescription>
              </div>
            </Field>
            <Field>
              <FieldLabel htmlFor="ri-desc">Description</FieldLabel>
              <Textarea id="ri-desc" rows={3} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !label.trim()}>
              {saving ? <Spinner /> : null}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
