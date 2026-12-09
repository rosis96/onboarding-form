"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { PASSWORD_HINT, PasswordInput } from "@/components/auth/password-input";
import { api, ApiError, errorMessage } from "@/lib/api";
import { ME_QUERY_KEY } from "@/lib/auth";
import type { User } from "@/lib/types";

type Invitation = { email: string; name: string | null; role: string; expires_at: string | null };

export function AcceptInvitation() {
  const params = useSearchParams();
  const [token] = useState(() => params.get("token") ?? "");

  // Remove the token from the address bar once read.
  useEffect(() => {
    if (token) window.history.replaceState(null, "", "/accept-invitation");
  }, [token]);

  const invitation = useQuery({
    queryKey: ["invitation", token],
    queryFn: () => api.get<{ data: Invitation }>(`/invitations/${encodeURIComponent(token)}`).then((r) => r.data),
    enabled: !!token,
  });

  if (!token || invitation.isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-medium">Invitation unavailable</CardTitle>
          <CardDescription>
            {invitation.error ? errorMessage(invitation.error) : "This invitation link is invalid."} Ask your administrator to send a new invitation.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline" className="w-full">
            <Link href="/login">Go to sign in</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (invitation.isLoading || !invitation.data) {
    return (
      <Card>
        <CardContent className="space-y-3 py-6">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </CardContent>
      </Card>
    );
  }

  return <InvitationForm token={token} invitation={invitation.data} />;
}

function InvitationForm({ token, invitation }: { token: string; invitation: Invitation }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [name, setName] = useState(invitation.name ?? "");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    setErrors({});
    setError(null);
    try {
      const res = await api.post<{ data: { user: User } }>(`/invitations/${encodeURIComponent(token)}/accept`, {
        name,
        password,
        password_confirmation: confirmation,
      });
      qc.setQueryData(ME_QUERY_KEY, res.data.user);
      router.replace("/admin");
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.errors).length) {
        setErrors(err.errors);
        if (err.errors.email) setError(err.errors.email[0]);
      } else setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg font-medium">Join Revcadence</CardTitle>
        <CardDescription>
          You&apos;ve been invited as <span className="font-medium text-foreground">{invitation.role}</span>. Set up your account for{" "}
          {invitation.email}.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} noValidate>
          <FieldGroup>
            {error ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="name">Full name</FieldLabel>
              <Input id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} />
              {errors.name ? <FieldDescription className="text-destructive">{errors.name[0]}</FieldDescription> : null}
            </Field>
            <Field data-invalid={!!errors.password}>
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <PasswordInput id="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!errors.password} />
              <FieldDescription className={errors.password ? "text-destructive" : undefined}>{errors.password?.[0] ?? PASSWORD_HINT}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="password_confirmation">Confirm password</FieldLabel>
              <PasswordInput id="password_confirmation" autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
            </Field>
            <Button type="submit" className="w-full" disabled={pending || !name || !password || password !== confirmation}>
              {pending ? <Spinner /> : null}
              Create account
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
