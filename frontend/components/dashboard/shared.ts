"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

/** Department keys used by roles, readiness items and export presets (backend ExportDataBuilder::DEPARTMENTS). */
export const DEPARTMENTS = [
  { value: "account_management", label: "Account management" },
  { value: "infrastructure", label: "Infrastructure" },
  { value: "lead_research", label: "Lead research" },
  { value: "copywriting", label: "Copywriting" },
  { value: "reply_handling", label: "Reply handling" },
] as const;

export type DirectoryUser = { id: string; name: string; email: string; department: string | null; roles: string[] };

/** Active team members for pickers (GET /team/directory). */
export function useTeamDirectory(enabled = true) {
  return useQuery({
    queryKey: ["team", "directory"],
    queryFn: async () => (await api.get<{ data: DirectoryUser[] }>("/team/directory")).data,
    staleTime: 5 * 60_000,
    enabled,
  });
}

/** Sentinel for "no filter" in Radix selects (which cannot hold an empty string). */
export const ALL = "all";
export const fromSelect = (v: string) => (v === ALL ? undefined : v);
