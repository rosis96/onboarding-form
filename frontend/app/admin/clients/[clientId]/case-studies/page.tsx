"use client";

import { useParams } from "next/navigation";
import { RecordManager } from "@/components/records/record-manager";

export default function Page() {
  const { clientId } = useParams<{ clientId: string }>();
  return <RecordManager entity="case-studies" clientId={clientId} description="Customer stories. External visibility is only available after approval." />;
}
