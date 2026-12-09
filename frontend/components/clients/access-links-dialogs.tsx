"use client";

import { useState } from "react";
import { AlertTriangle, Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, errorMessage } from "@/lib/api";
import { format } from "date-fns";
import type { AccessLink, FormKind } from "@/lib/types";

/** datetime-local value -> ISO string (null when empty). */
export function localToIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function isoToLocal(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : format(d, "yyyy-MM-dd'T'HH:mm");
}

/** Shows a freshly created/regenerated link URL exactly once. The URL lives only in component state. */
export function RevealedUrlDialog({ url, kind, onClose }: { url: string | null; kind?: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Dialog
      open={!!url}
      onOpenChange={(o) => {
        if (!o) {
          setCopied(false);
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{kind ? `New ${kind} link` : "New access link"}</DialogTitle>
          <DialogDescription>Copy this link now and share it with the client securely.</DialogDescription>
        </DialogHeader>
        <Alert>
          <AlertTriangle />
          <AlertTitle>This link will not be shown again</AlertTitle>
          <AlertDescription>
            For security only a short hint is stored for display. If you lose it, regenerate the link (the old one stops working).
          </AlertDescription>
        </Alert>
        <div className="flex gap-2">
          <Input readOnly value={url ?? ""} aria-label="Access link URL" onFocus={(e) => e.currentTarget.select()} className="font-mono text-xs" />
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url ?? "");
                setCopied(true);
                toast.success("Link copied.");
              } catch {
                toast.error("Could not copy automatically. Select the link and copy it manually.");
              }
            }}
          >
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        <DialogFooter>
          <Button
            type="button"
            onClick={() => {
              setCopied(false);
              onClose();
            }}
          >
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CreateLinkDialog({
  open,
  onOpenChange,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (body: { kind: FormKind; expires_at: string | null; require_otp: boolean }) => Promise<void>;
}) {
  const [kind, setKind] = useState<FormKind>("onboarding");
  const [expires, setExpires] = useState("");
  const [otp, setOtp] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = (o: boolean) => {
    if (pending) return;
    if (!o) {
      setExpires("");
      setOtp(false);
      setError(null);
    }
    onOpenChange(o);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setPending(true);
            setError(null);
            try {
              await onCreate({ kind, expires_at: localToIso(expires), require_otp: otp });
              setExpires("");
              setOtp(false);
            } catch (err) {
              setError(err instanceof ApiError ? (err.field("expires_at") ?? errorMessage(err)) : errorMessage(err));
            } finally {
              setPending(false);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>Create access link</DialogTitle>
            <DialogDescription>Any active link for the same form is revoked and replaced.</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="link-kind">Form</FieldLabel>
              <Select value={kind} onValueChange={(v) => setKind(v as FormKind)}>
                <SelectTrigger id="link-kind" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="onboarding">Onboarding</SelectItem>
                  <SelectItem value="infrastructure">Infrastructure</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field data-invalid={!!error}>
              <FieldLabel htmlFor="link-expires">Expires (optional)</FieldLabel>
              <Input
                id="link-expires"
                type="datetime-local"
                value={expires}
                onChange={(e) => setExpires(e.target.value)}
                aria-invalid={!!error}
                aria-describedby="link-expires-desc"
              />
              <FieldDescription id="link-expires-desc">Leave empty for no expiry.</FieldDescription>
            </Field>
            <Field orientation="horizontal">
              <Switch id="link-otp" checked={otp} onCheckedChange={setOtp} />
              <FieldLabel htmlFor="link-otp" className="font-normal">
                Require an emailed verification code
              </FieldLabel>
            </Field>
            {error ? <FieldError>{error}</FieldError> : null}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => close(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Spinner /> : null}
              Create link
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditLinkDialog({
  link,
  onClose,
  onSave,
}: {
  link: AccessLink;
  onClose: () => void;
  onSave: (body: { expires_at: string | null; require_otp: boolean }) => Promise<void>;
}) {
  const [expires, setExpires] = useState(isoToLocal(link.expires_at));
  const [otp, setOtp] = useState(link.require_otp);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setPending(true);
            setError(null);
            try {
              await onSave({ expires_at: localToIso(expires), require_otp: otp });
            } catch (err) {
              setError(err instanceof ApiError ? (err.field("expires_at") ?? errorMessage(err)) : errorMessage(err));
            } finally {
              setPending(false);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>Edit link settings</DialogTitle>
            <DialogDescription>
              {link.kind === "onboarding" ? "Onboarding" : "Infrastructure"} link ending {link.token_hint}
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field data-invalid={!!error}>
              <FieldLabel htmlFor="edit-link-expires">Expires</FieldLabel>
              <Input
                id="edit-link-expires"
                type="datetime-local"
                value={expires}
                onChange={(e) => setExpires(e.target.value)}
                aria-invalid={!!error}
                aria-describedby={error ? "edit-link-error" : "edit-link-desc"}
              />
              <FieldDescription id="edit-link-desc">Clear the value to remove the expiry.</FieldDescription>
              {error ? <FieldError id="edit-link-error">{error}</FieldError> : null}
            </Field>
            <Field orientation="horizontal">
              <Switch id="edit-link-otp" checked={otp} onCheckedChange={setOtp} />
              <FieldLabel htmlFor="edit-link-otp" className="font-normal">
                Require an emailed verification code
              </FieldLabel>
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Spinner /> : null}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SendLinkDialog({
  link,
  defaultEmail,
  defaultName,
  onClose,
  onSend,
}: {
  link: AccessLink;
  defaultEmail: string | null;
  defaultName: string | null;
  onClose: () => void;
  onSend: (body: { email: string | null; name: string | null; message: string | null }) => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const noRecipient = !email.trim() && !defaultEmail;

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setPending(true);
            setErrors({});
            try {
              await onSend({ email: email.trim() || null, name: name.trim() || null, message: message.trim() || null });
            } catch (err) {
              if (err instanceof ApiError && Object.keys(err.errors).length) {
                setErrors(Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v[0] ?? ""])));
              } else {
                setErrors({ _: errorMessage(err) });
              }
            } finally {
              setPending(false);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>Send link by email</DialogTitle>
            <DialogDescription>
              Emails the {link.kind} form link to the client. The link itself stays the same.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field data-invalid={!!errors.email}>
              <FieldLabel htmlFor="send-email">Recipient email</FieldLabel>
              <Input
                id="send-email"
                type="email"
                value={email}
                placeholder={defaultEmail ?? "client@example.com"}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={!!errors.email}
                aria-describedby="send-email-desc"
              />
              <FieldDescription id="send-email-desc">
                {defaultEmail ? `Leave empty to use the primary contact (${defaultEmail}).` : "No primary contact email is set; enter a recipient."}
              </FieldDescription>
              {errors.email ? <FieldError>{errors.email}</FieldError> : null}
            </Field>
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="send-name">Recipient name (optional)</FieldLabel>
              <Input id="send-name" value={name} placeholder={defaultName ?? ""} onChange={(e) => setName(e.target.value)} />
              {errors.name ? <FieldError>{errors.name}</FieldError> : null}
            </Field>
            <Field data-invalid={!!errors.message}>
              <FieldLabel htmlFor="send-message">Personal message (optional)</FieldLabel>
              <Textarea id="send-message" rows={3} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} />
              {errors.message ? <FieldError>{errors.message}</FieldError> : null}
            </Field>
            {errors._ ? <FieldError>{errors._}</FieldError> : null}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || noRecipient}>
              {pending ? <Spinner /> : null}
              Send email
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
