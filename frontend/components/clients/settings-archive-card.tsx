"use client";

import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Archive } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api, errorMessage } from "@/lib/api";
import type { ClientDetail } from "@/components/clients/types";

export function SettingsArchiveCard({ client }: { client: ClientDetail }) {
  const router = useRouter();
  const queryClient = useQueryClient();

  return (
    <Card className="border-destructive/30">
      <CardHeader>
        <CardTitle className="text-base font-medium">Archive client</CardTitle>
        <CardDescription>
          Archiving hides the client from active lists and revokes every active access link. Data is kept and the client can be
          restored later from the archived clients list.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ConfirmDialog
          trigger={
            <Button variant="destructive">
              <Archive aria-hidden />
              Archive client
            </Button>
          }
          title={`Archive ${client.company_name}?`}
          description="All active access links will be revoked immediately and the client will no longer be able to open their forms."
          confirmLabel="Archive client"
          confirmText={client.company_name}
          destructive
          onConfirm={async () => {
            try {
              await api.delete(`/clients/${client.id}`);
              toast.success(`${client.company_name} was archived.`);
              queryClient.removeQueries({ queryKey: ["client", client.id] });
              await queryClient.invalidateQueries({ queryKey: ["clients"] });
              router.push("/admin/clients");
            } catch (e) {
              toast.error(errorMessage(e));
              throw e;
            }
          }}
        />
      </CardContent>
    </Card>
  );
}
