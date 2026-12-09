"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { User } from "@/lib/types";

export type TeamMember = User & { direct_permissions?: { key: string; effect: "grant" | "deny" }[] };

export type RoleRow = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  department: string | null;
  is_system: boolean;
  users_count: number;
  permissions: string[];
};

export type PermissionRow = { key: string; name: string; group: string };

export type Invitation = {
  id: string;
  email: string;
  name: string | null;
  role: string | null;
  invited_by: string | null;
  expires_at: string | null;
  created_at: string | null;
};

export const rolesKey = ["team", "roles"] as const;

export function useRoles(enabled = true) {
  return useQuery({
    queryKey: rolesKey,
    queryFn: async () => (await api.get<{ data: RoleRow[] }>("/roles")).data,
    enabled,
  });
}

export function usePermissions(enabled = true) {
  return useQuery({
    queryKey: ["team", "permissions"],
    queryFn: async () => (await api.get<{ data: PermissionRow[] }>("/permissions")).data,
    staleTime: 10 * 60_000,
    enabled,
  });
}

/** Groups permissions by their `group` (area) for matrices. */
export function groupPermissions(perms: PermissionRow[]): [string, PermissionRow[]][] {
  const map = new Map<string, PermissionRow[]>();
  for (const p of perms) {
    const list = map.get(p.group) ?? [];
    list.push(p);
    map.set(p.group, list);
  }
  return [...map.entries()];
}
