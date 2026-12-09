"use client";

import { Lock } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useClient } from "@/components/clients/client-context";
import { CompanyForm, companyValuesFrom } from "@/components/clients/company-form";
import { CompanyDetails } from "@/components/clients/company-details";
import { useAuth } from "@/lib/auth";

export default function CompanyPage() {
  const { client, refetch } = useClient();
  const { can, canAny } = useAuth();
  const hasCompanyAccess = canAny("company.view", "company.manage") && !!client.company;
  const canEdit = can("clients.update");

  return (
    <div className="space-y-6">
      {!hasCompanyAccess ? (
        <Alert>
          <Lock />
          <AlertTitle>Some company details are restricted</AlertTitle>
          <AlertDescription>
            Business email, LinkedIn, headquarters, size, timezone and subsidiaries need the “View company information” permission.
          </AlertDescription>
        </Alert>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium">Company information</CardTitle>
          <CardDescription>Changes made here are kept even if the client later updates their onboarding form.</CardDescription>
        </CardHeader>
        <CardContent>
          <CompanyForm
            key={JSON.stringify(companyValuesFrom(client))}
            client={client}
            canEdit={canEdit}
            hasCompanyAccess={hasCompanyAccess}
            onSaved={refetch}
          />
        </CardContent>
      </Card>
      {hasCompanyAccess && client.company?.company_details && Object.keys(client.company.company_details).length > 0 ? (
        <CompanyDetails details={client.company.company_details} />
      ) : null}
    </div>
  );
}
