import type { SessionStart } from "@/lib/forms/public-types";

/**
 * In-memory handoff from the token page to /forms/session/[id] (client-side navigation keeps module state).
 * Deliberately NOT persisted to localStorage/sessionStorage: it only carries the masked OTP address and branding.
 */
const handoffs = new Map<string, Pick<SessionStart, "otp_sent_to" | "branding" | "kind">>();
const exchanges = new Map<string, Promise<SessionStart>>();

export function rememberSession(start: SessionStart) {
  handoffs.set(start.form_id, { otp_sent_to: start.otp_sent_to, branding: start.branding, kind: start.kind });
}

export function sessionHandoff(formId: string) {
  return handoffs.get(formId) ?? null;
}

/** De-duplicates the token exchange (React Strict Mode runs effects twice in development). */
export function exchangeOnce(token: string, run: () => Promise<SessionStart>): Promise<SessionStart> {
  let p = exchanges.get(token);
  if (!p) {
    p = run();
    exchanges.set(token, p);
    p.catch(() => exchanges.delete(token));
  }
  return p;
}
