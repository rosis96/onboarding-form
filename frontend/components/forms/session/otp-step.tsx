"use client";

import { useState } from "react";
import { MailIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { ApiError, api, errorMessage } from "@/lib/api";
import type { Branding } from "@/lib/forms/public-types";
import { ContactLine, StatusScreen } from "./session-screens";

/** Email verification step shown when the session requires an OTP (show endpoint returned 403 otp_required). */
export function OtpStep({
  formId,
  sentTo,
  branding,
  onVerified,
  onSessionLost,
}: {
  formId: string;
  sentTo: string | null;
  branding?: Branding | null;
  onVerified: () => void;
  onSessionLost: () => void;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [resending, setResending] = useState(false);
  const [maskedTo, setMaskedTo] = useState(sentTo);

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      await api.post(`/public/forms/${formId}/otp/verify`, { code });
      onVerified();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onSessionLost();
      else setError(err instanceof ApiError && err.status === 422 ? err.message : errorMessage(err));
    } finally {
      setPending(false);
    }
  };

  const resend = async () => {
    setResending(true);
    try {
      const res = await api.post<{ data: { sent: boolean; otp_sent_to: string | null } }>(`/public/forms/${formId}/otp/resend`);
      setMaskedTo(res.data.otp_sent_to);
      setCode("");
      setError(null);
      toast.success("A new code is on its way");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onSessionLost();
      else toast.error(errorMessage(err));
    } finally {
      setResending(false);
    }
  };

  return (
    <StatusScreen branding={branding} icon={<MailIcon className="size-5 text-muted-foreground" aria-hidden />} title="Check your email">
      <p>
        For your security, we sent a 6-digit verification code{maskedTo ? (
          <>
            {" "}to <span className="font-medium text-foreground">{maskedTo}</span>
          </>
        ) : null}
        . Enter it below to open your form.
      </p>
      <form onSubmit={verify} className="space-y-3 pt-1">
        <div className="space-y-1.5">
          <Label htmlFor="otp-code" className="text-foreground">
            Verification code
          </Label>
          <Input
            id="otp-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            autoFocus
            className="max-w-40 text-center font-mono text-lg tracking-[0.3em]"
            value={code}
            aria-invalid={!!error || undefined}
            aria-describedby={error ? "otp-error" : undefined}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          />
          {error ? (
            <p id="otp-error" className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending || code.length !== 6}>
            {pending ? <Spinner /> : null}
            Verify
          </Button>
          <Button type="button" variant="ghost" onClick={resend} disabled={resending}>
            {resending ? <Spinner /> : null}
            Send a new code
          </Button>
        </div>
      </form>
      <ContactLine branding={branding} />
    </StatusScreen>
  );
}
