"use client";

import { useParams } from "next/navigation";
import { RecordManager } from "@/components/records/record-manager";

export default function Page() {
  const { clientId } = useParams<{ clientId: string }>();
  return <RecordManager entity="services" clientId={clientId} description="Services and offers the client sells, with pricing, scope and linked ICPs." />;
}
