/**
 * Client workspace tabs. Each tab is a route segment under /admin/clients/[clientId]/<slug>
 * ("" = overview at /admin/clients/[clientId]). `permissions` = any-of; empty = always visible.
 */
export type WorkspaceTab = { slug: string; label: string; permissions: string[] };

export const WORKSPACE_TABS: WorkspaceTab[] = [
  { slug: "", label: "Overview", permissions: [] },
  { slug: "onboarding", label: "Onboarding", permissions: ["submissions.view"] },
  { slug: "infrastructure", label: "Infrastructure", permissions: ["submissions.view"] },
  { slug: "company", label: "Company", permissions: ["company.view"] },
  { slug: "contacts", label: "Contacts", permissions: ["contacts.view"] },
  { slug: "senders", label: "Senders", permissions: ["senders.view", "infrastructure.view"] },
  { slug: "services", label: "Services", permissions: ["services.view"] },
  { slug: "icps", label: "ICPs", permissions: ["icp.view"] },
  { slug: "blocklists", label: "Blocklists", permissions: ["blocklists.view"] },
  { slug: "case-studies", label: "Case Studies", permissions: ["case_studies.view"] },
  { slug: "value-props", label: "Value Props", permissions: ["messaging.view"] },
  { slug: "messaging", label: "Messaging", permissions: ["messaging.view"] },
  { slug: "reply-handling", label: "Reply Handling", permissions: ["reply_handling.view"] },
  { slug: "faqs", label: "FAQs", permissions: ["reply_handling.view"] },
  { slug: "calendars", label: "Calendars", permissions: ["calendars.view"] },
  { slug: "qualification", label: "Qualification", permissions: ["qualification.view"] },
  { slug: "documents", label: "Documents", permissions: ["files.view"] },
  { slug: "notes", label: "Internal Notes", permissions: ["notes.view"] },
  { slug: "activity", label: "Activity", permissions: [] },
  { slug: "exports", label: "Exports", permissions: ["exports.create", "exports.manage"] },
  { slug: "settings", label: "Settings", permissions: ["clients.update", "clients.links.manage", "clients.archive"] },
];
