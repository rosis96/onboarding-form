import { ApiError } from "@/lib/api";
import type { PatchResult } from "@/lib/forms/public-types";
import { mutationId } from "@/lib/forms/schema-utils";

export type AutosaveState = "idle" | "pending" | "saving" | "saved" | "offline" | "error" | "conflict" | "locked";

export type AutosaveStatus = { state: AutosaveState; savedAt: string | null; message?: string; retryable?: boolean };

export type PatchPayload = {
  answers: Record<string, unknown>;
  base_version: number;
  mutation_id: string;
  last_section_key: string | null;
};

type Options = {
  send: (payload: PatchPayload) => Promise<PatchResult>;
  version: number;
  delayMs: number;
  savedAt: string | null;
  /** Values to save as soon as the queue starts (e.g. local edits re-applied after a conflict reload). */
  initialPending?: Record<string, unknown> | null;
  onStatus: (status: AutosaveStatus) => void;
  onSaved: (result: PatchResult, keys: string[]) => void;
  onConflict: (error: ApiError) => void;
  onLocked: (error: ApiError) => void;
  onInvalid: (errors: Record<string, string[]>, keys: string[]) => void;
  onSessionLost: (error: ApiError) => void;
};

type Inflight = { answers: Record<string, unknown>; mutationId: string; baseVersion: number; lastSectionKey: string | null };

const MAX_BACKOFF = 30_000;

/**
 * Debounced, ordered autosave queue for the client form.
 *
 * - Only changed top-level keys are sent, with `base_version` (optimistic concurrency) and a `mutation_id`.
 * - One request is in flight at a time; edits made meanwhile are queued and sent next.
 * - Network/server failures retry with exponential backoff using the SAME mutation id, so a request that
 *   reached the server but lost its response is replayed idempotently instead of applied twice.
 */
export class AutosaveQueue {
  private pending = new Map<string, unknown>();
  private inflight: Inflight | null = null;
  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retries = 0;
  private stopped = false;
  private halted = false;
  private waiters: { resolve: () => void; reject: (e: unknown) => void }[] = [];
  private savedAt: string | null;
  version: number;
  lastSectionKey: string | null = null;

  constructor(private readonly opts: Options) {
    this.version = opts.version;
    this.savedAt = opts.savedAt;
    for (const [k, v] of Object.entries(opts.initialPending ?? {})) this.pending.set(k, v === undefined ? null : v);
  }

  start() {
    this.stopped = false;
    if (this.inflight || this.pending.size) this.schedule(0);
  }

  dispose() {
    this.stopped = true;
    this.clearTimers();
  }

  /** Stop permanently (conflict, lock or lost session). Unsaved values remain readable. */
  halt() {
    this.halted = true;
    this.clearTimers();
  }

  set(key: string, value: unknown) {
    if (this.halted) return;
    this.pending.set(key, value === undefined ? null : value);
    this.status({ state: "pending", savedAt: this.savedAt });
    this.schedule(this.opts.delayMs);
  }

  setSection(key: string | null) {
    this.lastSectionKey = key;
  }

  hasUnsaved(): boolean {
    return this.pending.size > 0 || this.inflight !== null;
  }

  /** Values not yet confirmed by the server (in flight first, then newer pending values). */
  unsavedValues(): Record<string, unknown> {
    return { ...(this.inflight?.answers ?? {}), ...Object.fromEntries(this.pending) };
  }

  /** Send everything now and resolve once nothing is left unsaved. Rejects if saving fails. */
  flush(): Promise<void> {
    if (this.halted) return Promise.reject(new Error("Saving is paused."));
    if (!this.hasUnsaved()) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      this.waiters.push({ resolve, reject });
      this.clearTimers();
      void this.run();
    });
  }

  retryNow() {
    this.retries = 0;
    this.clearTimers();
    void this.run();
  }

  private status(s: AutosaveStatus) {
    this.opts.onStatus(s);
  }

  private clearTimers() {
    if (this.timer) clearTimeout(this.timer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.timer = null;
    this.retryTimer = null;
  }

  private schedule(ms: number) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.run();
    }, ms);
  }

  private settleWaiters(error?: unknown) {
    const waiters = this.waiters;
    this.waiters = [];
    waiters.forEach((w) => (error ? w.reject(error) : w.resolve()));
  }

  private async run(): Promise<void> {
    if (this.stopped || this.halted || this.running) return;
    if (!this.inflight) {
      if (this.pending.size === 0) {
        this.settleWaiters();
        return;
      }
      this.inflight = {
        answers: Object.fromEntries(this.pending),
        mutationId: mutationId(),
        baseVersion: this.version,
        lastSectionKey: this.lastSectionKey,
      };
      this.pending.clear();
    }

    const current = this.inflight;
    this.running = true;
    this.status({ state: "saving", savedAt: this.savedAt });
    try {
      const result = await this.opts.send({
        answers: current.answers,
        base_version: current.baseVersion,
        mutation_id: current.mutationId,
        last_section_key: current.lastSectionKey,
      });
      this.running = false;
      this.inflight = null;
      this.retries = 0;
      this.version = result.lock_version;
      this.savedAt = result.saved_at;
      this.opts.onSaved(result, Object.keys(current.answers));
      if (this.pending.size > 0) {
        if (this.waiters.length) void this.run();
        else this.schedule(this.opts.delayMs);
        this.status({ state: "pending", savedAt: this.savedAt });
      } else {
        this.status({ state: "saved", savedAt: this.savedAt });
        this.settleWaiters();
      }
    } catch (e) {
      this.running = false;
      this.handleError(e, current);
    }
  }

  private handleError(e: unknown, current: Inflight) {
    const error = e instanceof ApiError ? e : new ApiError(0, {});
    const keys = Object.keys(current.answers);

    if (error.status === 409) {
      this.halt();
      this.status({ state: "conflict", savedAt: this.savedAt, message: error.message });
      this.settleWaiters(error);
      this.opts.onConflict(error);
      return;
    }
    if (error.status === 423) {
      this.halt();
      this.status({ state: "locked", savedAt: this.savedAt, message: error.message });
      this.settleWaiters(error);
      this.opts.onLocked(error);
      return;
    }
    if (error.status === 401 || (error.status === 403 && error.code === "otp_required")) {
      this.halt();
      this.status({ state: "error", savedAt: this.savedAt, message: error.message });
      this.settleWaiters(error);
      this.opts.onSessionLost(error);
      return;
    }
    if (error.status === 422) {
      // The server rejected these values; they are not retried until the person edits them again.
      this.inflight = null;
      this.status({ state: "error", savedAt: this.savedAt, message: "Some answers could not be saved. Check the highlighted questions." });
      this.opts.onInvalid(error.errors, keys);
      this.settleWaiters(error);
      if (this.pending.size > 0) this.schedule(this.opts.delayMs);
      return;
    }

    // Offline, rate limited or server error: retry the same mutation with backoff.
    const offline = error.status === 0 || (typeof navigator !== "undefined" && navigator.onLine === false);
    this.retries++;
    const delay = Math.min(MAX_BACKOFF, 1000 * 2 ** Math.min(this.retries, 5));
    this.status({
      state: offline ? "offline" : "error",
      savedAt: this.savedAt,
      message: offline ? "Offline – changes will retry" : error.message,
      retryable: true,
    });
    this.settleWaiters(error);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.run();
    }, delay);
  }
}
