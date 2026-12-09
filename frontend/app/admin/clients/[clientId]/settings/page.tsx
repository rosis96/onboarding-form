"use client";

import { Lock } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { useClient } from "@/components/clients/client-context";
import { AccessLinksCard } from "@/components/clients/access-links-card";
import { AssignmentsCard } from "@/components/clients/assignments-card";
import { SettingsAccountCard } from "@/components/clients/settings-account-card";
import { SettingsArchiveCard } from "@/components/clients/settings-archive-card";
import { SettingsStatusCard } from "@/components/clients/settings-status-card";
import { useAuth } from "@/lib/auth";

export default function ClientSettingsPage() {
  const { client, refetch } = useClient();
  const { can } = useAuth();
  const canUpdate = can("clients.update");
  const canLinks = can("clients.links.manage");
  const canArchive = can("clients.archive");
  const archived = !!client.archived_at || client.status === "archived";

  if (!canUpdate && !canLinks && !canArchive) {
    return (
      <EmptyState
        icon={Lock}
        title="No settings available"
        description="You need permission to update clients, manage access links or archive clients to use these settings."
      />
    );
  }

  return (
    <div className="space-y-6">
      {canLinks ? <AccessLinksCard client={client} onChanged={refetch} /> : null}
      {canUpdate ? (
        <>
          <SettingsAccountCard
            key={`${client.account_manager?.id ?? ""}|${client.target_launch_date ?? ""}`}
            client={client}
            onChanged={refetch}
          />
          <AssignmentsCard client={client} onChanged={refetch} />
        </>
      ) : null}
      <SettingsStatusCard client={client} canEdit={canUpdate} onChanged={refetch} />
      {canArchive && !archived ? <SettingsArchiveCard client={client} /> : null}
    </div>
  );
}
