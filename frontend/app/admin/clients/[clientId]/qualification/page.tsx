"use client";

import { useParams } from "next/navigation";
import { RecordTabs } from "@/components/records/record-tabs";

export default function Page() {
  const { clientId } = useParams<{ clientId: string }>();
  return (
    <RecordTabs
      clientId={clientId}
      items={[
        { value: "qualification", label: "Qualification rules", entity: "qualification-rules", description: "What counts as a qualified meeting." },
        { value: "routing", label: "Routing rules", entity: "routing-rules", description: "Which calendar or host receives a meeting, evaluated by priority." },
      ]}
    />
  );
}
