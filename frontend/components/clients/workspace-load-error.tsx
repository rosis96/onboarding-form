"use client";

import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, ChevronLeft, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";
import { QueryError } from "@/components/app/query-state";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { clientQueryKey } from "@/components/clients/client-context";

function BackLink() {
  return (
    <Button asChild variant="outline" size="sm">
      <Link href="/admin/clients">
        <ChevronLeft aria-hidden />
        Back to clients
      </Link>
    </Button>
  );
}

/**
 * Handles 404/403 for the workspace. Archived clients are soft-deleted, so the show endpoint returns 404 for them;
 * users who can archive are offered a restore attempt.
 */
export function WorkspaceLoadError({ error, clientId, onRetry }: { error: unknown; clientId: string; onRetry: () => void }) {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const status = error instanceof ApiError ? error.status : null;

  const restore = useMutation({
    mutationFn: () => api.post(`/clients/${clientId}/restore`),
    onSuccess: async () => {
      toast.success("Client restored");
      await queryClient.invalidateQueries({ queryKey: clientQueryKey(clientId) });
      await queryClient.invalidateQueries({ queryKey: ["clients"] });
    },
    onError: (e) => {
      toast.error(e instanceof ApiError && e.status === 404 ? "No archived client was found with this ID." : errorMessage(e));
    },
  });

  if (status === 404) {
    return (
      <EmptyState
        icon={Building2}
        title="Client not found"
        description={
          can("clients.archive")
            ? "This client does not exist or has been archived. If it was archived, you can restore it."
            : "This client does not exist, has been archived, or the link is incorrect."
        }
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <BackLink />
            {can("clients.archive") ? (
              <ConfirmDialog
                trigger={<Button size="sm">Restore archived client</Button>}
                title="Restore this client?"
                description="The client will be restored with the status Paused. Access links stay revoked; create new ones from Settings."
                confirmLabel="Restore"
                onConfirm={() => restore.mutateAsync()}
              />
            ) : null}
          </div>
        }
      />
    );
  }

  if (status === 403) {
    return (
      <EmptyState
        icon={Lock}
        title="You do not have access to this client"
        description="Ask an administrator to assign you to this client or grant you access to all clients."
        action={<BackLink />}
      />
    );
  }

  return (
    <div className="space-y-4">
      <QueryError error={error} onRetry={onRetry} title="Could not load this client" />
      <BackLink />
    </div>
  );
}
