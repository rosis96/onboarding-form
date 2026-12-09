"use client";

import { useParams } from "next/navigation";
import { RecordManager } from "@/components/records/record-manager";

export default function Page() {
  const { clientId } = useParams<{ clientId: string }>();
  return <RecordManager entity="value-propositions" clientId={clientId} description="Value propositions per service and ICP." />;
}
