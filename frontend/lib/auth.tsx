"use client";

import { createContext, useCallback, useContext, useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { api, ApiError, onUnauthorized } from "@/lib/api";
import type { User } from "@/lib/types";

type AuthContextValue = {
  user: User | null;
  isLoading: boolean;
  can: (permission: string) => boolean;
  canAny: (...permissions: string[]) => boolean;
  refresh: () => Promise<unknown>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export const ME_QUERY_KEY = ["auth", "me"] as const;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();

  const { data, isLoading, refetch } = useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: async () => {
      try {
        const res = await api.get<{ data: User }>("/auth/me", undefined, { redirectOn401: false });
        return res.data;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 5 * 60_000,
    retry: false,
  });

  useEffect(() => {
    onUnauthorized(() => {
      queryClient.setQueryData(ME_QUERY_KEY, null);
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "auth" });
      const next = encodeURIComponent(window.location.pathname + window.location.search);
      router.replace(`/login?next=${next}`);
    });
    return () => onUnauthorized(null);
  }, [queryClient, router]);

  useEffect(() => {
    if (!isLoading && data === null) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [data, isLoading, pathname, router]);

  const can = useCallback(
    (permission: string) => !!data && (data.is_super_admin === true || (data.permissions ?? []).includes(permission)),
    [data],
  );
  const canAny = useCallback((...permissions: string[]) => permissions.some((p) => can(p)), [can]);

  const logout = useCallback(async () => {
    try {
      await api.post("/auth/logout");
    } finally {
      queryClient.clear();
      router.replace("/login");
    }
  }, [queryClient, router]);

  const value = useMemo<AuthContextValue>(
    () => ({ user: data ?? null, isLoading, can, canAny, refresh: refetch, logout }),
    [data, isLoading, can, canAny, refetch, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

/** Convenience: returns whether the current user holds a permission. */
export function useCan(permission: string): boolean {
  return useAuth().can(permission);
}
