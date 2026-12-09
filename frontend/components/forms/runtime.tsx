"use client";

import { createContext, useContext } from "react";
import type { CsvParseResult, ScenarioTemplate } from "@/lib/forms/public-types";
import type { Answers, FileSummary, FormSchema } from "@/lib/types";

/**
 * The form renderer is shared by the live client form and the builder preview. Everything that talks to the
 * API goes through this adapter, so the preview can render the same components with local state only.
 */
export type FormAdapter = {
  mode: "live" | "preview";
  formId?: string;
  uploadFile?: (file: File, fieldKey: string) => Promise<FileSummary>;
  deleteFile?: (id: string) => Promise<void>;
  fileUrl?: (id: string) => Promise<string>;
  parseCsv?: (fileId: string, fieldKey: string) => Promise<CsvParseResult>;
  /** Flush pending autosave (e.g. before leaving for a calendar provider). */
  flush?: () => Promise<void>;
};

export const previewAdapter: FormAdapter = { mode: "preview" };

export type FormRuntime = {
  adapter: FormAdapter;
  schema: FormSchema;
  answers: Answers;
  setValue: (key: string, value: unknown) => void;
  errors: Record<string, string[]>;
  /** Whether a top-level field is editable right now. */
  canEdit: (fieldKey: string, sectionKey: string) => boolean;
  files: Record<string, FileSummary>;
  registerFile: (file: FileSummary) => void;
  scenarioTemplates: ScenarioTemplate[];
  /** `?calendar=` result after returning from a calendar provider. */
  calendarResult: string | null;
  /** Sections whose "Show more" area is expanded. */
  advancedOpen: Record<string, boolean>;
  setAdvancedOpen: (id: string, open: boolean) => void;
};

const RuntimeContext = createContext<FormRuntime | null>(null);

export const FormRuntimeProvider = RuntimeContext.Provider;

export function useFormRuntime(): FormRuntime {
  const ctx = useContext(RuntimeContext);
  if (!ctx) throw new Error("useFormRuntime must be used inside FormRuntimeProvider");
  return ctx;
}
