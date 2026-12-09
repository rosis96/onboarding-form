"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Minimal previous/next pager for server-paginated lists. */
export function SimplePager({
  page,
  lastPage,
  total,
  onPageChange,
  label = "items",
}: {
  page: number;
  lastPage: number;
  total?: number;
  onPageChange: (page: number) => void;
  label?: string;
}) {
  if (lastPage <= 1 && !total) return null;
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-2 pt-4 text-sm text-muted-foreground">
      <span>
        Page {page} of {Math.max(1, lastPage)}
        {typeof total === "number" ? ` · ${total} ${label}` : null}
      </span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          <ChevronLeft aria-hidden />
          Previous
        </Button>
        <Button variant="outline" size="sm" disabled={page >= lastPage} onClick={() => onPageChange(page + 1)}>
          Next
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </nav>
  );
}
