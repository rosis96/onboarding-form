import { ApiError } from "@/lib/api";

export type ProviderAvailability = { key: string; label: string; oauth: boolean; personal_token: boolean; configured: boolean; enabled: boolean };

export type EventType = { id: string; name: string; duration_minutes: number | null; booking_url: string | null; is_active: boolean; is_selected: boolean };

/** CalendarService::present(). Never contains credentials. */
export type CalendarConnection = {
  id: string;
  provider: string;
  provider_label: string;
  display_name: string | null;
  account_owner: string | null;
  account_email: string | null;
  booking_url: string | null;
  status: string;
  connection_method: string | null;
  is_verified: boolean;
  is_test: boolean;
  is_enabled: boolean;
  has_credentials: boolean;
  last_tested_at: string | null;
  last_synced_at: string | null;
  last_error: string | null;
  priority: number;
  meeting_host_id: string | null;
  backup_host_id: string | null;
  service_ids: string[];
  icp_profile_ids: string[];
  event_types: EventType[];
  external_account_id?: string | null;
  created_by_type?: string;
  created_at?: string | null;
  client?: { id: string; company_name: string };
};

export type ActionResult = { ok: boolean; message: string; count?: number };

export const CALENDAR_STATUSES = ["pending", "connected", "failed", "disconnected"];
export const CALENDAR_PROVIDERS = [
  { value: "calendly", label: "Calendly" },
  { value: "google", label: "Google Calendar" },
  { value: "microsoft", label: "Microsoft Outlook" },
  { value: "manual", label: "Booking link" },
];

/** Token/sync endpoints answer 422 with `{data, result: {ok:false, message}}` when the provider rejects the request. */
export function resultMessage(e: unknown): string | null {
  if (e instanceof ApiError) {
    const result = (e.body as { result?: ActionResult }).result;
    if (result?.message) return result.message;
  }
  return null;
}
