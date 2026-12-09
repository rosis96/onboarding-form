"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { PASSWORD_HINT, PasswordInput } from "@/components/auth/password-input";
import { api, ApiError, errorMessage } from "@/lib/api";

export function ResetPasswordForm() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get("token") ?? "";
  const email = params.get("email") ?? "";
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);

  if (!token || !email) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-medium">Link incomplete</CardTitle>
          <CardDescription>This password reset link is missing information. Request a new link and try again.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild className="w-full">
            <Link href="/forgot-password">Request a new link</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    setErrors({});
    try {
      await api.post("/auth/reset-password", { token, email, password, password_confirmation: confirmation });
      toast.success("Password updated. You can now sign in.");
      router.replace("/login");
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.errors).length) {
        setErrors(err.errors);
        if (err.errors.email) setError(err.errors.email[0]);
      } else {
        setError(errorMessage(err));
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg font-medium">Choose a new password</CardTitle>
        <CardDescription>For {email}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} noValidate>
          <FieldGroup>
            {error ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>
                  {error}{" "}
                  <Link href="/forgot-password" className="underline">
                    Request a new link
                  </Link>
                </AlertDescription>
              </Alert>
            ) : null}
            <Field data-invalid={!!errors.password}>
              <FieldLabel htmlFor="password">New password</FieldLabel>
              <PasswordInput id="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!errors.password} />
              <FieldDescription>{errors.password?.[0] ?? PASSWORD_HINT}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="password_confirmation">Confirm password</FieldLabel>
              <PasswordInput id="password_confirmation" autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
            </Field>
            <Button type="submit" className="w-full" disabled={pending || !password || password !== confirmation}>
              {pending ? <Spinner /> : null}
              Update password
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
