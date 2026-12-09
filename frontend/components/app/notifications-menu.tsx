"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { api, type Paginated } from "@/lib/api";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

type Notification = {
  id: string;
  data: { title?: string; body?: string; url?: string | null; type?: string };
  read_at: string | null;
  created_at: string;
};

export function NotificationsMenu() {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api.get<Paginated<Notification, { unread: number }>>("/notifications", { per_page: 15 }),
    refetchInterval: 60_000,
  });
  const markAll = useMutation({
    mutationFn: () => api.post("/notifications/read-all"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
  const markOne = useMutation({
    mutationFn: (id: string) => api.post(`/notifications/${id}/read`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
  const unread = data?.meta.unread ?? 0;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
          <Bell />
          {unread > 0 ? <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-info" aria-hidden /> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-sm font-medium">Notifications</span>
          <Button variant="ghost" size="xs" disabled={!unread || markAll.isPending} onClick={() => markAll.mutate()}>
            Mark all read
          </Button>
        </div>
        <ScrollArea className="max-h-96">
          {!data?.data.length ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">You&apos;re all caught up.</p>
          ) : (
            <ul className="divide-y">
              {data.data.map((n) => {
                const content = (
                  <div className={cn("space-y-0.5 px-3 py-2.5 text-sm", !n.read_at && "bg-info/5")}>
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium">{n.data.title ?? "Notification"}</span>
                      {!n.read_at ? <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-info" aria-label="Unread" /> : null}
                    </div>
                    {n.data.body ? <p className="line-clamp-2 text-muted-foreground">{n.data.body}</p> : null}
                    <p className="text-xs text-muted-foreground">{formatRelative(n.created_at)}</p>
                  </div>
                );
                return (
                  <li key={n.id}>
                    {n.data.url ? (
                      <Link href={n.data.url} className="block hover:bg-secondary" onClick={() => !n.read_at && markOne.mutate(n.id)}>
                        {content}
                      </Link>
                    ) : (
                      <button type="button" className="block w-full text-left hover:bg-secondary" onClick={() => !n.read_at && markOne.mutate(n.id)}>
                        {content}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
