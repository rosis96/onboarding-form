"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { PasswordInput } from "@/components/auth/password-input";
import { api, ApiError, errorMessage } from "@/lib/api";
import { ME_QUERY_KEY } from "@/lib/auth";
import type { User } from "@/lib/types";

const loginSchema = z.object({
  email: z.email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
  remember: z.boolean(),
});
type LoginValues = z.infer<typeof loginSchema>;

/** Only allow in-app relative redirects. */
function safeNext(next: string | null): string {
  if (next && next.startsWith("/admin") && !next.startsWith("//")) return next;
  return "/admin";
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<"credentials" | "two-factor">("credentials");
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm<LoginValues>({ resolver: zodResolver(loginSchema), defaultValues: { email: "", password: "", remember: false } });

  const finish = (user: User) => {
    queryClient.setQueryData(ME_QUERY_KEY, user);
    router.replace(safeNext(params.get("next")));
  };

  const remember = useWatch({ control: form.control, name: "remember" });

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      const res = await api.post<{ data: { two_factor_required: boolean; user?: User } }>("/auth/login", values);
      if (res.data.two_factor_required) {
        setStep("two-factor");
      } else if (res.data.user) {
        finish(res.data.user);
      }
    } catch (e) {
      if (e instanceof ApiError && e.errors.email) {
        form.setError("email", { message: e.errors.email[0] });
      } else {
        setFormError(errorMessage(e));
      }
    }
  });

  if (step === "two-factor") {
    return <TwoFactorStep onDone={finish} onBack={() => setStep("credentials")} />;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg font-medium">Sign in</CardTitle>
        <CardDescription>Use your Revcadence team account.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            {formError ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            ) : null}
            <Field data-invalid={!!form.formState.errors.email}>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input id="email" type="email" autoComplete="username" autoFocus aria-invalid={!!form.formState.errors.email} {...form.register("email")} />
              <FieldError errors={[form.formState.errors.email]} />
            </Field>
            <Field data-invalid={!!form.formState.errors.password}>
              <div className="flex items-center justify-between">
                <FieldLabel htmlFor="password">Password</FieldLabel>
                <Link href="/forgot-password" className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                  Forgot password?
                </Link>
              </div>
              <PasswordInput id="password" autoComplete="current-password" aria-invalid={!!form.formState.errors.password} {...form.register("password")} />
              <FieldError errors={[form.formState.errors.password]} />
            </Field>
            <Field orientation="horizontal">
              <Checkbox id="remember" checked={remember} onCheckedChange={(v) => form.setValue("remember", !!v)} />
              <FieldLabel htmlFor="remember" className="font-normal">
                Keep me signed in on this device
              </FieldLabel>
            </Field>
            <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? <Spinner /> : null}
              Sign in
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}

function TwoFactorStep({ onDone, onBack }: { onDone: (user: User) => void; onBack: () => void }) {
  const [useRecovery, setUseRecovery] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const body = useRecovery ? { recovery_code: value.trim() } : { code: value.replace(/\s/g, "") };
      const res = await api.post<{ data: { user: User } }>("/auth/two-factor", body);
      onDone(res.data.user);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg font-medium">Two-factor authentication</CardTitle>
        <CardDescription>
          {useRecovery ? "Enter one of your saved recovery codes." : "Enter the 6-digit code from your authenticator app."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} noValidate>
          <FieldGroup>
            <Field data-invalid={!!error}>
              <FieldLabel htmlFor="otp">{useRecovery ? "Recovery code" : "Authentication code"}</FieldLabel>
              <Input
                id="otp"
                autoFocus
                autoComplete="one-time-code"
                inputMode={useRecovery ? "text" : "numeric"}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                aria-invalid={!!error}
                aria-describedby={error ? "otp-error" : undefined}
              />
              {error ? (
                <p id="otp-error" role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              ) : null}
            </Field>
            <Button type="submit" className="w-full" disabled={pending || !value.trim()}>
              {pending ? <Spinner /> : null}
              Verify
            </Button>
            <div className="flex justify-between text-sm">
              <button type="button" className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={onBack}>
                Back
              </button>
              <button
                type="button"
                className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                onClick={() => {
                  setUseRecovery((v) => !v);
                  setValue("");
                  setError(null);
                }}
              >
                {useRecovery ? "Use authenticator code" : "Use a recovery code"}
              </button>
            </div>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
