"use client";

import { useParams } from "next/navigation";
import { BlocklistManager } from "@/components/blocklists/blocklist-manager";

export default function Page() {
  const { clientId } = useParams<{ clientId: string }>();
  return <BlocklistManager clientId={clientId} />;
}
