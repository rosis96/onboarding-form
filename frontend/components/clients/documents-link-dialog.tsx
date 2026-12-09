"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link2Off } from "lucide-react";
import { toast } from "sonner";
import { linkTypeFor, LINK_TYPES, type LinkRecord } from "@/components/clients/documents-shared";
import type { FileItem } from "@/components/clients/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { api, errorMessage, type Paginated } from "@/lib/api";

function useRecords(clientId: string, entity: string | undefined) {
  return useQuery({
    queryKey: ["client", clientId, "records", entity, { per_page: 100 }],
    queryFn: () => api.get<Paginated<LinkRecord>>(`/clients/${clientId}/records/${entity}`, { per_page: 100 }),
    enabled: !!entity,
    retry: false,
  });
}

function LinkedName({ clientId, type, id }: { clientId: string; type: string; id: string }) {
  const def = linkTypeFor(type);
  const { data, isLoading, isError } = useRecords(clientId, def?.entity);
  if (!def) return <span>{id}</span>;
  if (isLoading) return <span className="text-muted-foreground">Loading…</span>;
  const record = data?.data.find((r) => r.id === id);
  if (isError || !record) return <span className="text-muted-foreground">Record {id.slice(-6)} (not available)</span>;
  return <span>{def.name(record)}</span>;
}

/** Link a file to a related client record, or remove existing links. Render with `key={file.id}`. */
export function DocumentsLinkDialog({ clientId, file, onClose }: { clientId: string; file: FileItem; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [type, setType] = useState(LINK_TYPES[0]!.type);
  const [recordId, setRecordId] = useState("");
  const def = linkTypeFor(type)!;
  const records = useRecords(clientId, def.entity);
  const links = file.links ?? [];

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["client", clientId, "files"] });

  const link = useMutation({
    mutationFn: () => api.patch(`/clients/${clientId}/files/${file.id}`, { link: { type, id: recordId } }),
    onSuccess: () => {
      toast.success("File linked");
      invalidate();
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const unlink = useMutation({
    mutationFn: (l: { type: string; id: string }) => api.patch(`/clients/${clientId}/files/${file.id}`, { unlink: { type: l.type, id: l.id } }),
    onSuccess: () => {
      toast.success("Link removed");
      invalidate();
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const available = (records.data?.data ?? []).filter((r) => !links.some((l) => l.type === type && l.id === r.id));

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Related records</DialogTitle>
          <DialogDescription>Link “{file.name}” to a record of this client.</DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <h3 className="text-sm font-medium">Current links</h3>
          {links.length === 0 ? (
            <p className="text-sm text-muted-foreground">This file is not linked to any record.</p>
          ) : (
            <ul className="space-y-1.5">
              {links.map((l) => (
                <li key={`${l.type}-${l.id}`} className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <Badge variant="secondary" className="font-normal">
                      {linkTypeFor(l.type)?.label ?? l.type}
                    </Badge>
                    <span className="truncate">
                      <LinkedName clientId={clientId} type={l.type} id={l.id} />
                    </span>
                  </span>
                  <Button variant="ghost" size="icon-sm" aria-label="Remove link" disabled={unlink.isPending} onClick={() => unlink.mutate(l)}>
                    <Link2Off aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="link-type">Record type</Label>
            <Select
              value={type}
              onValueChange={(v) => {
                setType(v);
                setRecordId("");
              }}
            >
              <SelectTrigger id="link-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LINK_TYPES.map((t) => (
                  <SelectItem key={t.type} value={t.type}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="link-record">Record</Label>
            <Select value={recordId} onValueChange={setRecordId} disabled={records.isLoading || records.isError || available.length === 0}>
              <SelectTrigger id="link-record" className="w-full">
                <SelectValue
                  placeholder={
                    records.isLoading ? "Loading…" : records.isError ? "Not available" : available.length === 0 ? "No records" : "Choose a record"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {available.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {def.name(r)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {records.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage(records.error)}
          </p>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button onClick={() => link.mutate()} disabled={!recordId || link.isPending}>
            {link.isPending ? <Spinner /> : null}
            Link record
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
