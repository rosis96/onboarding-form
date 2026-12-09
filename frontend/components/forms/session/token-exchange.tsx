"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, api } from "@/lib/api";
import type { SessionStart } from "@/lib/forms/public-types";
import { exchangeOnce, rememberSession } from "@/lib/forms/session-handoff";
import type { FormKind } from "@/lib/types";
import { LinkProblemScreen, LoadingScreen } from "./session-screens";

type Problem = { title: string; message: string };

function problemFor(e: unknown): Problem {
  if (e instanceof ApiError) {
    if (e.status === 404 || e.status === 422 || e.code === "link_invalid") {
      return {
        title: "This link is no longer valid",
        message: "The link may have expired, been replaced with a newer one, or been revoked. Please contact your account manager for a new link.",
      };
    }
    if (e.status === 423) return { title: "This form is unavailable", message: e.message || "This form is currently unavailable. Please contact your account manager." };
    if (e.status === 429) return { title: "Too many attempts", message: "Please wait a minute and then open your link again." };
    if (e.status === 0) return { title: "You appear to be offline", message: "Check your internet connection, then reload this page." };
  }
  return { title: "Something went wrong", message: "We could not open your form. Please reload the page, or contact your account manager if this keeps happening." };
}

/**
 * Exchanges the secure link token for an HttpOnly session cookie, then replaces the URL with
 * /forms/session/{id} so the token leaves the address bar and browser history.
 */
export function TokenExchange({ kind, token }: { kind: FormKind; token: string }) {
  const router = useRouter();
  const [problem, setProblem] = useState<Problem | null>(null);

  useEffect(() => {
    let cancelled = false;
    exchangeOnce(token, () => api.post<{ data: SessionStart }>("/public/form-sessions", { token }).then((r) => r.data))
      .then((start) => {
        if (cancelled) return;
        if (start.kind !== kind) {
          setProblem({
            title: "This link is for a different form",
            message: "Please open the link exactly as it appears in your email, or contact your account manager.",
          });
          return;
        }
        rememberSession(start);
        router.replace(`/forms/session/${start.form_id}`);
      })
      .catch((e) => {
        if (!cancelled) setProblem(problemFor(e));
      });
    return () => {
      cancelled = true;
    };
  }, [kind, token, router]);

  if (problem) return <LinkProblemScreen title={problem.title} message={problem.message} />;
  return <LoadingScreen />;
}
