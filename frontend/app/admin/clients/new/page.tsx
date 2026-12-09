"use client";

import Link from "next/link";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { useAuth } from "@/lib/auth";
import { CreateClientForm } from "./create-client-form";

export default function NewClientPage() {
  const { can, user } = useAuth();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="New client" description="Creates the client workspace, both form instances, two secure access links and the readiness checklist." />
      {user && !can("clients.create") ? (
        <EmptyState
          icon={Lock}
          title="You cannot create clients"
          description="Ask an administrator for the “Create clients” permission."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/admin/clients">Back to clients</Link>
            </Button>
          }
        />
      ) : (
        <CreateClientForm />
      )}
    </div>
  );
}
