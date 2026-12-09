"use client";

import { PageHeader } from "@/components/app/page-header";
import { GlobalRecordTable } from "@/components/records/global-record-table";

export default function Page() {
  return (
    <>
      <PageHeader title="Case studies" description="Customer stories across all your clients, with approval and visibility status." />
      <GlobalRecordTable entity="case-studies" />
    </>
  );
}
