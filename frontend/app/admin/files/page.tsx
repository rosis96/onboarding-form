"use client";

import { PageHeader } from "@/components/app/page-header";
import { GlobalFiles } from "@/components/records/global-files";

export default function Page() {
  return (
    <>
      <PageHeader title="Files" description="Files uploaded across all your clients. Downloads use short-lived signed links." />
      <GlobalFiles />
    </>
  );
}
