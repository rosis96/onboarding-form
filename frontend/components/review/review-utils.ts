"use client";

import { useQueryClient } from "@tanstack/react-query";
import type { FormField, FormKind, FormSchema } from "@/lib/types";

export const formQueryKey = (clientId: string, kind: FormKind) => ["client", clientId, "form", kind] as const;

/** Invalidates the form view plus the workspace header and overview after a review mutation. */
export function useInvalidateReview(clientId: string, kind: FormKind) {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: formQueryKey(clientId, kind) }),
      qc.invalidateQueries({ queryKey: ["client", clientId], exact: true }),
      qc.invalidateQueries({ queryKey: ["client", clientId, "overview"] }),
      qc.invalidateQueries({ queryKey: ["client", clientId, "readiness"] }),
    ]);
}

/** Top-level field lookup by key (dotted keys resolve to the top-level field). */
export function findField(schema: FormSchema | null | undefined, key: string | null | undefined): { field: FormField; sectionKey: string } | null {
  if (!schema || !key) return null;
  const top = key.split(".")[0];
  for (const section of schema.sections ?? []) {
    const field = section.fields.find((f) => f.key === top);
    if (field) return { field, sectionKey: section.key };
  }
  return null;
}

export function sectionTitle(schema: FormSchema | null | undefined, key: string | null | undefined): string | null {
  if (!key) return null;
  return schema?.sections.find((s) => s.key === key)?.title ?? key;
}

/** Fields that carry an answer (display-only types are skipped). */
export function answerableFields(fields: FormField[]): FormField[] {
  return fields.filter((f) => !f.archived && f.type !== "heading" && f.type !== "info");
}
