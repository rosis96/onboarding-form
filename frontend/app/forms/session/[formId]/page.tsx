import { Suspense } from "react";
import type { Metadata } from "next";
import { FormSessionPage } from "@/components/forms/session/form-session";
import { LoadingScreen } from "@/components/forms/session/session-screens";

export const metadata: Metadata = {
  title: "Your form",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ formId: string }> }) {
  const { formId } = await params;
  return (
    <Suspense fallback={<LoadingScreen />}>
      <FormSessionPage formId={formId} />
    </Suspense>
  );
}
