"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/app/page-header";
import { ExportBuilder } from "@/components/exports/export-builder";
import { ExportHistory } from "@/components/exports/export-history";
import { useAuth } from "@/lib/auth";

export default function ExportsPage() {
  const { can } = useAuth();
  return (
    <div className="space-y-6">
      <PageHeader
        title="Exports"
        description={can("exports.manage") ? "Generate client data exports and manage every export in the workspace." : "Generate client data exports and download your recent exports."}
      />
      {can("exports.create") ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-medium">New export</CardTitle>
            <CardDescription>Choose clients, what to include and a format.</CardDescription>
          </CardHeader>
          <CardContent>
            <ExportBuilder />
          </CardContent>
        </Card>
      ) : null}
      <section className="space-y-3" aria-labelledby="export-history-heading">
        <h2 id="export-history-heading" className="text-base font-medium">
          History
        </h2>
        <ExportHistory />
      </section>
    </div>
  );
}
