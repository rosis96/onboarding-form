export const FALLBACK_FILE_CATEGORIES = [
  "general", "logo", "sender_photo", "case_study", "brand_guidelines", "sales_deck", "brochure", "previous_campaign",
  "product_documentation", "marketing", "pitch", "icp_documentation", "blocklist", "lead_list", "business_document", "other",
];

export const FILE_STATUSES = ["pending_scan", "clean", "quarantined", "scan_failed"] as const;

export const FILE_STATUS_LABELS: Record<string, string> = {
  pending_scan: "Scan pending",
  clean: "Clean",
  quarantined: "Quarantined",
  scan_failed: "Scan failed",
};

type LinkRecord = Record<string, unknown> & { id: string };

/** Related record types accepted by PATCH /files/{f} `link`, mapped to their records entity. */
export const LINK_TYPES: { type: string; label: string; entity: string; name: (r: LinkRecord) => string }[] = [
  { type: "service", label: "Service", entity: "services", name: (r) => String(r.name ?? "Untitled service") },
  { type: "case_study", label: "Case study", entity: "case-studies", name: (r) => String(r.title ?? r.customer_name ?? "Untitled case study") },
  { type: "faq", label: "FAQ", entity: "faqs", name: (r) => String(r.question ?? "Untitled FAQ") },
  { type: "reply_scenario", label: "Reply scenario", entity: "reply-scenarios", name: (r) => String(r.title ?? "Untitled scenario") },
  {
    type: "sender_profile",
    label: "Sender profile",
    entity: "senders",
    name: (r) => [r.first_name, r.last_name].filter(Boolean).join(" ") || String(r.display_name ?? "Unnamed sender"),
  },
  { type: "icp_profile", label: "ICP profile", entity: "icps", name: (r) => String(r.name ?? "Untitled ICP") },
];

export type { LinkRecord };

export function linkTypeFor(type: string) {
  return LINK_TYPES.find((t) => t.type === type);
}
