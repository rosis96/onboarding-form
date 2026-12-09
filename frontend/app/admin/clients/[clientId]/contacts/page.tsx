"use client";

import { useParams } from "next/navigation";
import { RecordManager } from "@/components/records/record-manager";

export default function Page() {
  const { clientId } = useParams<{ clientId: string }>();
  return <RecordManager entity="contacts" clientId={clientId} description="People at the client we work with, and their roles." />;
}
