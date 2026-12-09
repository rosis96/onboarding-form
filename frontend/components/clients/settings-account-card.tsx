"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useDirectory } from "@/components/clients/assignments-card";
import type { ClientDetail } from "@/components/clients/types";

const NONE = "__none";

/** Account manager and target launch date. Keyed by the parent on the saved values so it resets after saving. */
export function SettingsAccountCard({ client, onChanged }: { client: ClientDetail; onChanged: () => Promise<unknown> }) {
  const queryClient = useQueryClient();
  const directory = useDirectory();
  const initialManager = client.account_manager?.id ?? NONE;
  const initialDate = client.target_launch_date ?? "";
  const [manager, setManager] = useState(initialManager);
  const [date, setDate] = useState(initialDate);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const dirty = manager !== initialManager || date !== initialDate;

  // The current manager may be inactive and missing from the directory; keep them selectable.
  const users = directory.data ?? [];
  const options =
    client.account_manager && !users.some((u) => u.id === client.account_manager!.id)
      ? [{ id: client.account_manager.id, name: client.account_manager.name, email: "" }, ...users]
      : users;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const body: Record<string, string | null> = {};
    if (manager !== initialManager) body.account_manager_id = manager === NONE ? null : manager;
    if (date !== initialDate) body.target_launch_date = date || null;
    setPending(true);
    setErrors({});
    try {
      await api.patch(`/clients/${client.id}`, body);
      toast.success("Account settings saved.");
      await queryClient.invalidateQueries({ queryKey: ["client", client.id, "overview"] });
      await onChanged();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.errors).length) {
        setErrors(Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v[0] ?? ""])));
      } else {
        toast.error(errorMessage(err));
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base font-medium">Account</CardTitle>
        <CardDescription>The account manager is also added to the team assignments.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={save} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={!!errors.account_manager_id}>
              <FieldLabel htmlFor="account-manager">Account manager</FieldLabel>
              <Select value={manager} onValueChange={setManager} disabled={directory.isLoading}>
                <SelectTrigger id="account-manager" className="w-full" aria-invalid={!!errors.account_manager_id}>
                  <SelectValue placeholder={directory.isLoading ? "Loading…" : "Not assigned"} />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  <SelectItem value={NONE}>Not assigned</SelectItem>
                  {options.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {directory.isError ? <FieldDescription>Could not load the team directory.</FieldDescription> : null}
              {errors.account_manager_id ? <FieldError>{errors.account_manager_id}</FieldError> : null}
            </Field>
            <Field data-invalid={!!errors.target_launch_date}>
              <FieldLabel htmlFor="target-launch">Target launch date</FieldLabel>
              <Input
                id="target-launch"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                aria-invalid={!!errors.target_launch_date}
                aria-describedby={errors.target_launch_date ? "target-launch-error" : undefined}
              />
              {errors.target_launch_date ? <FieldError id="target-launch-error">{errors.target_launch_date}</FieldError> : null}
            </Field>
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={!dirty || pending}>
              {pending ? <Spinner /> : null}
              Save
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!dirty || pending}
              onClick={() => {
                setManager(initialManager);
                setDate(initialDate);
                setErrors({});
              }}
            >
              Discard
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
