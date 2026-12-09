"use client";

import { PageHeader } from "@/components/app/page-header";
import { GlobalRecordTabs } from "@/components/records/global-record-tabs";

export default function Page() {
  return (
    <>
      <PageHeader title="Messaging" description="Value propositions, messaging profiles, claims and restrictions across all your clients." />
      <GlobalRecordTabs
        items={[
          { value: "value-props", label: "Value propositions", entity: "value-propositions" },
          { value: "profiles", label: "Messaging profiles", entity: "messaging-profiles" },
          { value: "claims", label: "Claims", entity: "approved-claims" },
          { value: "restrictions", label: "Restrictions", entity: "messaging-restrictions" },
        ]}
      />
    </>
  );
}
