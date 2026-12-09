"use client";

import { PageHeader } from "@/components/app/page-header";
import { GlobalRecordTabs } from "@/components/records/global-record-tabs";

export default function Page() {
  return (
    <>
      <PageHeader title="Reply handling" description="Reply scenarios, FAQs, escalation contacts and meeting scenarios across all your clients." />
      <GlobalRecordTabs
        items={[
          { value: "scenarios", label: "Reply scenarios", entity: "reply-scenarios" },
          { value: "faqs", label: "FAQs", entity: "faqs" },
          { value: "escalation", label: "Escalation contacts", entity: "escalation-contacts" },
          { value: "meetings", label: "Meeting scenarios", entity: "meeting-scenarios" },
        ]}
      />
    </>
  );
}
