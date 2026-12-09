"use client";

import { useClientId } from "@/components/clients/client-context";
import { DocumentsList } from "@/components/clients/documents-list";

export default function ClientDocumentsPage() {
  const clientId = useClientId();
  return (
    <section aria-labelledby="documents-heading" className="space-y-4">
      <div className="space-y-1">
        <h2 id="documents-heading" className="text-base font-medium">
          Documents
        </h2>
        <p className="text-sm text-muted-foreground">Files uploaded by the client or your team. Downloads use short-lived signed links and are audited.</p>
      </div>
      <DocumentsList clientId={clientId} />
    </section>
  );
}
