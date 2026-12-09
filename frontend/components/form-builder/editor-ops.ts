import type { FieldType, FormField, FormSchema, FormSection } from "@/lib/types";

export type Selection = { kind: "form" } | { kind: "section"; uid: string } | { kind: "field"; uid: string };

/** Structural operations the editor exposes to its panes. */
export type EditorOps = {
  addSection: () => void;
  deleteSection: (uid: string) => void;
  moveSection: (from: number, to: number) => void;
  updateSection: (uid: string, patch: Partial<FormSection>) => void;
  updateForm: (patch: Partial<FormSchema>) => void;
  addField: (sectionUid: string, type: FieldType, index?: number) => void;
  addChild: (groupUid: string, type: FieldType) => void;
  duplicateField: (uid: string) => void;
  setArchived: (uid: string, archived: boolean) => void;
  deleteField: (uid: string) => void;
  moveFieldTo: (uid: string, sectionUid: string, index: number) => void;
  moveFieldBy: (uid: string, delta: number) => void;
  reorderChildren: (groupUid: string, from: number, to: number) => void;
  updateField: (uid: string, fn: (f: FormField) => FormField) => void;
  stopAutoKey: (uid: string) => void;
  restoreSchema: (schema: FormSchema) => void;
};
