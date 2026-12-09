"use client";

import { useClientId } from "@/components/clients/client-context";
import { NotesList } from "@/components/clients/notes-list";

export default function ClientNotesPage() {
  const clientId = useClientId();
  return (
    <section aria-labelledby="notes-heading" className="space-y-4">
      <div className="space-y-1">
        <h2 id="notes-heading" className="text-base font-medium">
          Internal notes
        </h2>
        <p className="text-sm text-muted-foreground">Observations, instructions and follow-up tasks. Never visible to the client.</p>
      </div>
      <NotesList clientId={clientId} />
    </section>
  );
}
