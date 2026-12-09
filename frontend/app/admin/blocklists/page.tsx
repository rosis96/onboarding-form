"use client";

import { PageHeader } from "@/components/app/page-header";
import { GlobalBlocklists } from "@/components/blocklists/global-blocklists";

export default function Page() {
  return (
    <>
      <PageHeader title="Blocklists" description="Global suppression rules and links to each client blocklist." />
      <GlobalBlocklists />
    </>
  );
}
