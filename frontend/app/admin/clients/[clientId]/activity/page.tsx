"use client";

import { ActivityTimeline } from "@/components/clients/activity-timeline";
import { useClientId } from "@/components/clients/client-context";

export default function ClientActivityPage() {
  const clientId = useClientId();
  return (
    <section aria-labelledby="activity-heading" className="space-y-4">
      <div className="space-y-1">
        <h2 id="activity-heading" className="text-base font-medium">
          Activity
        </h2>
        <p className="text-sm text-muted-foreground">A timeline of changes, reviews and access for this client.</p>
      </div>
      <ActivityTimeline clientId={clientId} />
    </section>
  );
}
