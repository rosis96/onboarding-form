"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Copy, Download, KeyRound, ShieldCheck, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { PasswordInput } from "@/components/auth/password-input";
import { api, ApiError, errorMessage } from "@/lib/api";
import { ME_QUERY_KEY } from "@/lib/auth";
import type { User } from "@/lib/types";

type Setup = { secret: string; otpauth_url: string; qr_svg: string };
type PasswordAction = "begin" | "disable" | "regenerate";

/** Encodes backend-generated SVG markup as a data URL so it renders as an image (never injected as HTML). */
function svgDataUrl(svg: string): string {
  const bytes = new TextEncoder().encode(svg);
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}

function fieldError(e: unknown, field: string): string {
  return e instanceof ApiError ? (e.field(field) ?? errorMessage(e)) : errorMessage(e);
}

export function TwoFactorCard({ user }: { user: User }) {
  const queryClient = useQueryClient();
  const [action, setAction] = useState<PasswordAction | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);

  const setEnabled = (enabled: boolean) =>
    queryClient.setQueryData<User | null>(ME_QUERY_KEY, (prev) => (prev ? { ...prev, two_factor_enabled: enabled } : prev));

  const onPassword = async (password: string) => {
    if (action === "begin") {
      const res = await api.post<{ data: Setup }>("/account/two-factor", { password });
      setSetup(res.data);
    } else if (action === "disable") {
      await api.delete("/account/two-factor", { password });
      setEnabled(false);
      toast.success("Two-factor authentication disabled.");
    } else if (action === "regenerate") {
      const res = await api.post<{ data: { recovery_codes: string[] } }>("/account/two-factor/recovery-codes", { password });
      setCodes(res.data.recovery_codes);
      toast.success("New recovery codes generated. Your old codes no longer work.");
    }
    setAction(null);
  };

  return (
    <Card id="security" className="scroll-mt-20">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base font-medium">
          Two-factor authentication
          {user.two_factor_enabled ? (
            <span className="inline-flex items-center gap-1 text-sm font-normal text-success">
              <ShieldCheck className="size-4" aria-hidden /> On
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-sm font-normal text-muted-foreground">
              <ShieldOff className="size-4" aria-hidden /> Off
            </span>
          )}
        </CardTitle>
        <CardDescription>Require a code from an authenticator app when you sign in.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 pt-4">
        {codes ? (
          <RecoveryCodes codes={codes} onDone={() => setCodes(null)} />
        ) : setup ? (
          <ConfirmSetup
            setup={setup}
            onCancel={() => setSetup(null)}
            onConfirmed={(c) => {
              setSetup(null);
              setEnabled(true);
              setCodes(c);
              toast.success("Two-factor authentication is on.");
            }}
          />
        ) : user.two_factor_enabled ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setAction("regenerate")}>
              <KeyRound aria-hidden />
              Regenerate recovery codes
            </Button>
            <Button variant="outline" className="text-destructive" onClick={() => setAction("disable")}>
              <ShieldOff aria-hidden />
              Disable two-factor
            </Button>
          </div>
        ) : (
          <Button onClick={() => setAction("begin")}>
            <ShieldCheck aria-hidden />
            Set up two-factor
          </Button>
        )}
      </CardContent>
      {action ? <PasswordDialog key={action} action={action} onClose={() => setAction(null)} onSubmit={onPassword} /> : null}
    </Card>
  );
}

const ACTION_TEXT: Record<PasswordAction, { title: string; description: string; confirm: string; destructive?: boolean }> = {
  begin: { title: "Confirm your password", description: "Enter your password to start setting up two-factor authentication.", confirm: "Continue" },
  disable: {
    title: "Disable two-factor authentication?",
    description: "Your account will be protected by your password only. Enter your password to confirm.",
    confirm: "Disable",
    destructive: true,
  },
  regenerate: { title: "Regenerate recovery codes?", description: "Your existing recovery codes will stop working. Enter your password to confirm.", confirm: "Regenerate" },
};

function PasswordDialog({ action, onClose, onSubmit }: { action: PasswordAction; onClose: () => void; onSubmit: (password: string) => Promise<void> }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const text = ACTION_TEXT[action];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError("Enter your password.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      await onSubmit(password);
    } catch (err) {
      setError(fieldError(err, "password"));
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent>
        <form onSubmit={submit} noValidate className="space-y-4">
          <DialogHeader>
            <DialogTitle>{text.title}</DialogTitle>
            <DialogDescription>{text.description}</DialogDescription>
          </DialogHeader>
          <Field data-invalid={!!error}>
            <FieldLabel htmlFor="tf-password">Password</FieldLabel>
            <PasswordInput
              id="tf-password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={!!error}
              aria-describedby={error ? "tf-password-error" : undefined}
            />
            {error ? <FieldError id="tf-password-error">{error}</FieldError> : null}
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" variant={text.destructive ? "destructive" : "default"} disabled={pending}>
              {pending ? <Spinner /> : null}
              {text.confirm}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ConfirmSetup({ setup, onCancel, onConfirmed }: { setup: Setup; onCancel: () => void; onConfirmed: (codes: string[]) => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = code.replace(/\s/g, "");
    if (!/^\d{6}$/.test(clean)) {
      setError("Enter the 6-digit code from your app.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const res = await api.post<{ data: { recovery_codes: string[] } }>("/account/two-factor/confirm", { code: clean });
      onConfirmed(res.data.recovery_codes);
    } catch (err) {
      setError(fieldError(err, "code"));
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Scan the QR code with an authenticator app (1Password, Google Authenticator, Authy…).</li>
        <li>Enter the 6-digit code it shows to finish.</li>
      </ol>
      <div className="flex flex-wrap items-start gap-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={svgDataUrl(setup.qr_svg)} alt="QR code for your authenticator app" width={192} height={192} className="rounded-md border bg-white p-2" />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-sm">Can&apos;t scan? Enter this key manually:</p>
          <code className="block rounded-md bg-muted px-3 py-2 font-mono text-sm break-all select-all">{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</code>
        </div>
      </div>
      <FieldGroup className="max-w-xs">
        <Field data-invalid={!!error}>
          <FieldLabel htmlFor="tf-code">Verification code</FieldLabel>
          <Input
            id="tf-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            aria-invalid={!!error}
            aria-describedby={error ? "tf-code-error" : undefined}
          />
          {error ? <FieldError id="tf-code-error">{error}</FieldError> : null}
        </Field>
      </FieldGroup>
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? <Spinner /> : null}
          Verify and enable
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const text = codes.join("\n");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Recovery codes copied.");
    } catch {
      toast.error("Could not copy. Select the codes and copy them manually.");
    }
  };
  const download = () => {
    const blob = new Blob([`Revcadence recovery codes\nEach code can be used once.\n\n${text}\n`], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "revcadence-recovery-codes.txt";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <Alert>
        <AlertTriangle className="text-warning" />
        <AlertTitle>Save your recovery codes now</AlertTitle>
        <AlertDescription>They are shown only once. Use one to sign in if you lose access to your authenticator app. Each code works once.</AlertDescription>
      </Alert>
      <ul className="grid max-w-md grid-cols-2 gap-2 rounded-md border bg-muted p-3 font-mono text-sm" aria-label="Recovery codes">
        {codes.map((c) => (
          <li key={c} className="select-all">
            {c}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={copy}>
          <Copy aria-hidden />
          Copy
        </Button>
        <Button variant="outline" onClick={download}>
          <Download aria-hidden />
          Download .txt
        </Button>
        <Button onClick={onDone}>I have saved my codes</Button>
      </div>
      <FieldDescription>Store them in a password manager or another safe place.</FieldDescription>
    </div>
  );
}
