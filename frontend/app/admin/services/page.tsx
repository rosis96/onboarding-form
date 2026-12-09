"use client";

import { PageHeader } from "@/components/app/page-header";
import { GlobalRecordTable } from "@/components/records/global-record-table";

export default function Page() {
  return (
    <>
      <PageHeader title="Services and offers" description="Services, pricing and offers across all your clients." />
      <GlobalRecordTable entity="services" />
    </>
  );
}
