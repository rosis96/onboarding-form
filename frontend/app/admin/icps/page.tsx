"use client";

import { PageHeader } from "@/components/app/page-header";
import { GlobalRecordTabs } from "@/components/records/global-record-tabs";

export default function Page() {
  return (
    <>
      <PageHeader title="ICP management" description="Ideal customer profiles and example companies across all your clients." />
      <GlobalRecordTabs
        items={[
          { value: "icps", label: "ICP profiles", entity: "icps" },
          { value: "examples", label: "Example companies", entity: "example-companies" },
        ]}
      />
    </>
  );
}
