"use client";

import { useParams } from "next/navigation";
import { RecordTabs } from "@/components/records/record-tabs";

export default function Page() {
  const { clientId } = useParams<{ clientId: string }>();
  return (
    <RecordTabs
      clientId={clientId}
      items={[
        { value: "icps", label: "ICP profiles", entity: "icps", description: "Ideal customer profiles with firmographics, targeting and exclusions." },
        { value: "examples", label: "Example companies", entity: "example-companies", description: "Companies that illustrate a good fit." },
      ]}
    />
  );
}
