"use client";

import { useParams } from "next/navigation";
import { RecordTabs } from "@/components/records/record-tabs";

export default function Page() {
  const { clientId } = useParams<{ clientId: string }>();
  return (
    <RecordTabs
      clientId={clientId}
      items={[
        { value: "senders", label: "Sender profiles", entity: "senders", description: "Identities used for outreach. Each sender needs a recorded authorization before approval." },
        { value: "domains", label: "Domains", entity: "domains", description: "Primary, secondary and sending domains, and domains that must not be used." },
        { value: "infrastructure", label: "Email infrastructure", entity: "email-infrastructure", description: "Email provider, sending setup, history and restrictions." },
      ]}
    />
  );
}
