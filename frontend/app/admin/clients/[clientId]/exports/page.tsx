"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useClient } from "@/components/clients/client-context";
import { ExportBuilder } from "@/components/exports/export-builder";
import { ExportHistory } from "@/components/exports/export-history";
import { useAuth } from "@/lib/auth";

export default function ClientExportsPage() {
  // The workspace layout loads the client (GET /clients/{id}) and provides it via context.
  const { client, clientId } = useClient();
  const { can } = useAuth();

  return (
    <div className="space-y-6">
      {can("exports.create") ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-medium">Export client data</CardTitle>
            <CardDescription>Generate an export of {client.company_name}&apos;s information.</CardDescription>
          </CardHeader>
          <CardContent>
            <ExportBuilder key={clientId} fixedClient={{ id: clientId, company_name: client.company_name }} />
          </CardContent>
        </Card>
      ) : null}
      <section className="space-y-3" aria-labelledby="client-export-history">
        <h2 id="client-export-history" className="text-base font-medium">
          Export history
        </h2>
        <ExportHistory clientId={clientId} showClient={false} />
      </section>
    </div>
  );
}
