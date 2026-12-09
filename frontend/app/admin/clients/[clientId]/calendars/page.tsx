"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { CalendarManager, OAuthReturnToast } from "@/components/calendars/calendar-manager";
import { RecordTabs } from "@/components/records/record-tabs";

export default function Page() {
  const { clientId } = useParams<{ clientId: string }>();
  return (
    <>
      <Suspense fallback={null}>
        <OAuthReturnToast clientId={clientId} />
      </Suspense>
      <RecordTabs
        clientId={clientId}
        items={[
          { value: "connections", label: "Connections", content: <CalendarManager clientId={clientId} /> },
          { value: "hosts", label: "Meeting hosts", entity: "meeting-hosts", description: "People who attend booked meetings." },
          { value: "preferences", label: "Meeting preferences", entity: "meeting-preferences", description: "Duration, availability, limits and notice periods." },
        ]}
      />
    </>
  );
}
