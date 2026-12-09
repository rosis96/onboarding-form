"use client";

import { PageHeader } from "@/components/app/page-header";
import { GlobalCalendars } from "@/components/calendars/global-calendars";

export default function Page() {
  return (
    <>
      <PageHeader title="Calendar integrations" description="Calendar connections across all your clients. Credentials are never shown." />
      <GlobalCalendars />
    </>
  );
}
