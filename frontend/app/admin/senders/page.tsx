"use client";

import { PageHeader } from "@/components/app/page-header";
import { GlobalRecordTable } from "@/components/records/global-record-table";

export default function Page() {
  return (
    <>
      <PageHeader title="Sender profiles" description="Sender identities across all your clients. Open a client to edit, authorize or approve." />
      <GlobalRecordTable entity="senders" />
    </>
  );
}
