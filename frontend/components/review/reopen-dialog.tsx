"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { api, errorMessage } from "@/lib/api";
import type { FormSchema } from "@/lib/types";
import { answerableFields } from "@/components/review/review-utils";

function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

export function ReopenDialog({
  open,
  onOpenChange,
  submissionId,
  schema,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  submissionId: string;
  schema: FormSchema;
  onDone: () => Promise<unknown>;
}) {
  const [mode, setMode] = useState<"all" | "partial">("partial");
  const [sections, setSections] = useState<string[]>([]);
  const [fields, setFields] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (mode === "partial" && sections.length === 0 && fields.length === 0) {
      setError("Choose at least one section or question to reopen.");
      return;
    }
    setError(null);
    setPending(true);
    try {
      await api.post(`/submissions/${submissionId}/reopen`, {
        mode,
        sections: mode === "partial" ? sections : [],
        fields: mode === "partial" ? fields : [],
        message: message.trim() || null,
      });
      await onDone();
      toast.success(mode === "all" ? "The whole form is open for changes." : "The selected parts are open for changes.");
      setSections([]);
      setFields([]);
      setMessage("");
      onOpenChange(false);
    } catch (e) {
      setError(errorMessage(e));
      toast.error(errorMessage(e));
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !pending && onOpenChange(v)}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Reopen form</DialogTitle>
          <DialogDescription>
            The form moves to “Changes requested” so the client can edit it again. Approval is removed. Submitted answers stay in the revision history.
          </DialogDescription>
        </DialogHeader>

        <RadioGroup value={mode} onValueChange={(v) => setMode(v as "all" | "partial")} aria-label="What to reopen">
          <div className="flex items-start gap-3">
            <RadioGroupItem id="reopen-partial" value="partial" className="mt-0.5" />
            <Label htmlFor="reopen-partial" className="flex flex-col items-start gap-0.5 font-normal">
              <span className="font-medium">Specific sections or questions</span>
              <span className="text-xs text-muted-foreground">Only what you select becomes editable.</span>
            </Label>
          </div>
          <div className="flex items-start gap-3">
            <RadioGroupItem id="reopen-all" value="all" className="mt-0.5" />
            <Label htmlFor="reopen-all" className="flex flex-col items-start gap-0.5 font-normal">
              <span className="font-medium">The complete form</span>
              <span className="text-xs text-muted-foreground">Every question becomes editable.</span>
            </Label>
          </div>
        </RadioGroup>

        {mode === "partial" ? (
          <fieldset className="max-h-80 space-y-3 overflow-y-auto rounded-md border p-3">
            <legend className="px-1 text-xs text-muted-foreground">Sections and questions</legend>
            {schema.sections.map((s) => {
              const sid = `reopen-s-${s.key}`;
              const sectionChecked = sections.includes(s.key);
              return (
                <div key={s.key} className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Checkbox id={sid} checked={sectionChecked} onCheckedChange={() => setSections((l) => toggle(l, s.key))} />
                    <Label htmlFor={sid} className="font-medium">
                      {s.title} <span className="font-normal text-muted-foreground">(whole section)</span>
                    </Label>
                  </div>
                  {!sectionChecked ? (
                    <div className="space-y-1 pl-6">
                      {answerableFields(s.fields)
                        .filter((f) => f.type !== "integration")
                        .map((f) => {
                          const fid = `reopen-f-${s.key}-${f.key}`;
                          return (
                            <div key={f.key} className="flex items-start gap-2">
                              <Checkbox id={fid} className="mt-0.5" checked={fields.includes(f.key)} onCheckedChange={() => setFields((l) => toggle(l, f.key))} />
                              <Label htmlFor={fid} className="font-normal">
                                {f.label}
                              </Label>
                            </div>
                          );
                        })}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </fieldset>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="reopen-message">Message to the client (optional)</Label>
          <Textarea id="reopen-message" rows={3} maxLength={5000} value={message} onChange={(e) => setMessage(e.target.value)} aria-describedby="reopen-message-hint" />
          <p id="reopen-message-hint" className="text-xs text-muted-foreground">
            When set, a clarification request is created and the client is emailed.
          </p>
        </div>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button type="button" onClick={submit} disabled={pending}>
            {pending ? <Spinner /> : null}
            Reopen
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
