import type { Metadata } from "next";
import { CalendarX2 } from "lucide-react";

export const metadata: Metadata = { title: "Calendar connection" };

/**
 * Landing page for calendar OAuth callbacks whose state could not be matched (expired or already used),
 * so the original page is unknown. The user returns to where they started and tries again.
 */
export default function CalendarConnectedPage() {
  return (
    <main className="flex min-h-svh items-center justify-center bg-secondary px-4">
      <div className="w-full max-w-md rounded-lg border bg-card p-6 text-center">
        <CalendarX2 className="mx-auto mb-3 size-8 text-warning" aria-hidden />
        <h1 className="text-base font-medium">This connection attempt has expired</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          For security, calendar authorization links are only valid for 15 minutes and can be used once. No calendar was connected. Close this
          tab, return to the page where you started and choose <span className="font-medium text-foreground">Connect</span> again.
        </p>
      </div>
    </main>
  );
}
