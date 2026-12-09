/** ISO 3166-1 alpha-2 codes. Names come from Intl.DisplayNames (English) with the code as fallback. */
export const COUNTRY_CODES = [
  "AD", "AE", "AF", "AG", "AI", "AL", "AM", "AO", "AQ", "AR", "AS", "AT", "AU", "AW", "AX", "AZ", "BA", "BB", "BD", "BE",
  "BF", "BG", "BH", "BI", "BJ", "BL", "BM", "BN", "BO", "BQ", "BR", "BS", "BT", "BV", "BW", "BY", "BZ", "CA", "CC", "CD",
  "CF", "CG", "CH", "CI", "CK", "CL", "CM", "CN", "CO", "CR", "CU", "CV", "CW", "CX", "CY", "CZ", "DE", "DJ", "DK", "DM",
  "DO", "DZ", "EC", "EE", "EG", "EH", "ER", "ES", "ET", "FI", "FJ", "FK", "FM", "FO", "FR", "GA", "GB", "GD", "GE", "GF",
  "GG", "GH", "GI", "GL", "GM", "GN", "GP", "GQ", "GR", "GS", "GT", "GU", "GW", "GY", "HK", "HM", "HN", "HR", "HT", "HU",
  "ID", "IE", "IL", "IM", "IN", "IO", "IQ", "IR", "IS", "IT", "JE", "JM", "JO", "JP", "KE", "KG", "KH", "KI", "KM", "KN",
  "KP", "KR", "KW", "KY", "KZ", "LA", "LB", "LC", "LI", "LK", "LR", "LS", "LT", "LU", "LV", "LY", "MA", "MC", "MD", "ME",
  "MF", "MG", "MH", "MK", "ML", "MM", "MN", "MO", "MP", "MQ", "MR", "MS", "MT", "MU", "MV", "MW", "MX", "MY", "MZ", "NA",
  "NC", "NE", "NF", "NG", "NI", "NL", "NO", "NP", "NR", "NU", "NZ", "OM", "PA", "PE", "PF", "PG", "PH", "PK", "PL", "PM",
  "PN", "PR", "PS", "PT", "PW", "PY", "QA", "RE", "RO", "RS", "RU", "RW", "SA", "SB", "SC", "SD", "SE", "SG", "SH", "SI",
  "SJ", "SK", "SL", "SM", "SN", "SO", "SR", "SS", "ST", "SV", "SX", "SY", "SZ", "TC", "TD", "TF", "TG", "TH", "TJ", "TK",
  "TL", "TM", "TN", "TO", "TR", "TT", "TV", "TW", "TZ", "UA", "UG", "UM", "US", "UY", "UZ", "VA", "VC", "VE", "VG", "VI",
  "VN", "VU", "WF", "WS", "XK", "YE", "YT", "ZA", "ZM", "ZW",
] as const;

let regionNames: Intl.DisplayNames | null | undefined;

export function countryName(code: string): string {
  if (regionNames === undefined) {
    try {
      regionNames = new Intl.DisplayNames(["en"], { type: "region" });
    } catch {
      regionNames = null;
    }
  }
  try {
    return regionNames?.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

let countryOptionsCache: { value: string; label: string }[] | null = null;

export function countryOptions(): { value: string; label: string }[] {
  if (!countryOptionsCache) {
    countryOptionsCache = COUNTRY_CODES.map((c) => ({ value: c, label: countryName(c) })).sort((a, b) =>
      a.label.localeCompare(b.label),
    );
  }
  return countryOptionsCache;
}

const FALLBACK_TIMEZONES = [
  "UTC", "Europe/London", "Europe/Paris", "Europe/Berlin", "America/New_York", "America/Chicago", "America/Denver",
  "America/Los_Angeles", "Asia/Dubai", "Asia/Kolkata", "Asia/Singapore", "Asia/Tokyo", "Australia/Sydney",
];

let timezoneCache: { value: string; label: string }[] | null = null;

export function timezoneOptions(): { value: string; label: string }[] {
  if (!timezoneCache) {
    let zones: string[] = FALLBACK_TIMEZONES;
    try {
      const supported = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone");
      if (supported?.length) zones = supported.includes("UTC") ? supported : ["UTC", ...supported];
    } catch {
      // keep fallback
    }
    timezoneCache = zones.map((z) => ({ value: z, label: z.replace(/_/g, " ") }));
  }
  return timezoneCache;
}

export const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "NZD", "CHF", "SEK", "NOK", "DKK", "PLN", "INR", "SGD", "AED", "ZAR", "JPY", "BRL", "MXN"];

export const HANDLING_METHODS: { value: string; label: string }[] = [
  { value: "respond_independently", label: "Respond independently" },
  { value: "guide_to_meeting", label: "Guide the prospect toward a meeting" },
  { value: "share_information", label: "Share approved information" },
  { value: "share_document", label: "Share an approved document" },
  { value: "ask_qualifying_questions", label: "Ask qualifying questions" },
  { value: "schedule_follow_up", label: "Schedule a follow-up" },
  { value: "forward_to_client", label: "Forward to us" },
  { value: "request_approval", label: "Request our approval first" },
  { value: "close_conversation", label: "Close the conversation" },
  { value: "apply_suppression", label: "Apply suppression (stop contacting)" },
  { value: "custom", label: "Follow custom instructions" },
];
