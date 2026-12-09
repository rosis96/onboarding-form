"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { FieldType } from "@/lib/types";
import { FIELD_CATEGORIES } from "./types";

/** Categorised picker of field types. `allowed` comes from the meta endpoint (and nesting rules). */
export function FieldPalette({
  open,
  onOpenChange,
  allowed,
  title = "Add a field",
  onPick,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  allowed: string[];
  title?: string;
  onPick: (type: FieldType) => void;
}) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const categories = FIELD_CATEGORIES.map((c) => ({
    ...c,
    types: c.types.filter(
      (t) =>
        allowed.includes(t.type) &&
        (!needle || t.label.toLowerCase().includes(needle) || t.type.includes(needle) || t.description.toLowerCase().includes(needle)),
    ),
  })).filter((c) => c.types.length);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) setQ("");
        onOpenChange(v);
      }}
    >
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Choose a field type. You can change its settings in the inspector.</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            aria-label="Search field types"
            placeholder="Search field types"
            className="pl-8"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoFocus
          />
        </div>
        <div className="space-y-4">
          {categories.map((c) => (
            <section key={c.label} aria-label={c.label}>
              <h3 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{c.label}</h3>
              <ul className="grid gap-2 sm:grid-cols-2">
                {c.types.map((t) => (
                  <li key={t.type}>
                    <button
                      type="button"
                      onClick={() => {
                        onPick(t.type);
                        setQ("");
                        onOpenChange(false);
                      }}
                      className="flex w-full items-start gap-3 rounded-lg border p-3 text-left hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                    >
                      <t.icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span>
                        <span className="block text-sm font-medium">{t.label}</span>
                        <span className="block text-xs text-muted-foreground">{t.description}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {categories.length === 0 ? <p className="text-sm text-muted-foreground">No field types match “{q}”.</p> : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
