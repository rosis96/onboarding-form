"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { WORKSPACE_TABS } from "@/components/clients/workspace-tabs";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

export function WorkspaceTabNav({ clientId }: { clientId: string }) {
  const pathname = usePathname();
  const { canAny } = useAuth();
  const activeRef = useRef<HTMLAnchorElement | null>(null);
  const base = `/admin/clients/${clientId}`;

  const tabs = WORKSPACE_TABS.filter((t) => t.permissions.length === 0 || canAny(...t.permissions));

  const isActive = (slug: string) => {
    if (slug === "") return pathname === base || pathname === `${base}/`;
    const href = `${base}/${slug}`;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  // Keep the active tab visible inside the horizontally scrolling nav.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pathname]);

  return (
    <nav aria-label="Client workspace" className="-mx-1 overflow-x-auto border-b [scrollbar-width:thin]">
      <ul className="flex min-w-max items-stretch gap-1 px-1">
        {tabs.map((tab) => {
          const active = isActive(tab.slug);
          const href = tab.slug ? `${base}/${tab.slug}` : base;
          return (
            <li key={tab.slug || "overview"} className="flex">
              <Link
                ref={active ? activeRef : undefined}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative inline-flex min-h-9 items-center rounded-t-md px-3 text-sm whitespace-nowrap outline-none transition-colors",
                  "focus-visible:ring-3 focus-visible:ring-ring/50",
                  active
                    ? "font-medium text-foreground after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:bg-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
