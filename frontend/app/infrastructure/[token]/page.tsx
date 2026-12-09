import type { Metadata } from "next";
import { TokenExchange } from "@/components/forms/session/token-exchange";

export const metadata: Metadata = {
  title: "Opening your form",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <TokenExchange kind="infrastructure" token={token} />;
}
