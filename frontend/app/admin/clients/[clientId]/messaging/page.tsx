"use client";

import { useParams } from "next/navigation";
import { RecordTabs } from "@/components/records/record-tabs";

export default function Page() {
  const { clientId } = useParams<{ clientId: string }>();
  return (
    <RecordTabs
      clientId={clientId}
      items={[
        { value: "profiles", label: "Messaging profiles", entity: "messaging-profiles", description: "Tone, voice and writing preferences." },
        { value: "claims", label: "Claims", entity: "approved-claims", description: "Claims we may make, and claims that are prohibited." },
        { value: "restrictions", label: "Restrictions", entity: "messaging-restrictions", description: "Words and terms to avoid or use, and legal or industry restrictions." },
      ]}
    />
  );
}
