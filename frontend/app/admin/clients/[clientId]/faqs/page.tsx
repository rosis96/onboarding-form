"use client";

import { useParams } from "next/navigation";
import { RecordManager } from "@/components/records/record-manager";

export default function Page() {
  const { clientId } = useParams<{ clientId: string }>();
  return <RecordManager entity="faqs" clientId={clientId} description="Questions prospects ask and the approved answers." />;
}
