"use client";

import { useParams } from "next/navigation";
import { RecordTabs } from "@/components/records/record-tabs";

export default function Page() {
  const { clientId } = useParams<{ clientId: string }>();
  return (
    <RecordTabs
      clientId={clientId}
      items={[
        { value: "scenarios", label: "Reply scenarios", entity: "reply-scenarios", description: "How to handle each type of prospect reply." },
        { value: "settings", label: "General settings", entity: "reply-settings", description: "General reply-handling preferences." },
        { value: "escalation", label: "Escalation contacts", entity: "escalation-contacts", description: "Who to contact when a reply needs the client." },
        { value: "meetings", label: "Meeting scenarios", entity: "meeting-scenarios", description: "How to handle meeting requests, reschedules and cancellations." },
      ]}
    />
  );
}
