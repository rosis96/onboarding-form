"use client";

import { Lock } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { InvitationsTab } from "@/components/team/invitations-tab";
import { MembersTab } from "@/components/team/members-tab";
import { RolesTab } from "@/components/team/roles-tab";
import { useAuth } from "@/lib/auth";

export default function TeamPage() {
  const { can, user } = useAuth();
  const canTeam = can("team.manage");

  if (!user) return <PageHeader title="Team" />;
  if (!canTeam) {
    return (
      <div>
        <PageHeader title="Team" />
        <EmptyState
          icon={Lock}
          title="Access restricted"
          description={
            can("roles.manage")
              ? "Viewing team members and roles also requires the “Manage team members” permission."
              : "You need the “Manage team members” permission."
          }
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Team" description="Manage team members, invitations, roles and permissions." />
      <Tabs defaultValue="members">
        <TabsList>
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="invitations">Invitations</TabsTrigger>
          <TabsTrigger value="roles">Roles</TabsTrigger>
        </TabsList>
        <TabsContent value="members" className="pt-4">
          <MembersTab />
        </TabsContent>
        <TabsContent value="invitations" className="pt-4">
          <InvitationsTab />
        </TabsContent>
        <TabsContent value="roles" className="pt-4">
          <RolesTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
