import { StatusBadge } from "@/components/app/status-badge";
import { formatDate, humanize } from "@/lib/format";
import type { ColumnSpec, EntityConfig, FieldDef, RecordRow, RelationSource } from "./types";
import { displayValue, idsOf, opts } from "./utils";

/*
 * Per-entity UI configuration. Field names, enums and limits mirror backend/app/Support/ClientEntities.php.
 */

const name = (r: Record<string, unknown>) => String(r.name ?? r.title ?? r.id);
const personName = (r: Record<string, unknown>) => [r.first_name, r.last_name].filter(Boolean).join(" ") || String(r.name ?? r.id);

export const REL = {
  services: { entity: "services", area: "services", label: name } satisfies RelationSource,
  icps: { entity: "icps", area: "icp", label: name } satisfies RelationSource,
  caseStudies: { entity: "case-studies", area: "case_studies", label: name } satisfies RelationSource,
  contacts: { entity: "contacts", area: "contacts", label: personName } satisfies RelationSource,
  senders: { entity: "senders", area: "senders", label: personName } satisfies RelationSource,
  escalation: { entity: "escalation-contacts", area: "reply_handling", label: name } satisfies RelationSource,
  hosts: { entity: "meeting-hosts", area: "calendars", label: name } satisfies RelationSource,
  calendars: {
    path: "/calendars",
    area: "calendars",
    label: (r: Record<string, unknown>) => String(r.display_name || r.provider_label || r.id),
  } satisfies RelationSource,
};

const TEXT = 20000;
const STR = 255;

const t = (n: string, label: string, extra: Partial<FieldDef> = {}): FieldDef => ({ name: n, label, type: "text", maxLength: STR, ...extra });
const ta = (n: string, label: string, extra: Partial<FieldDef> = {}): FieldDef => ({ name: n, label, type: "textarea", maxLength: TEXT, ...extra });
const b = (n: string, label: string, extra: Partial<FieldDef> = {}): FieldDef => ({ name: n, label, type: "boolean", ...extra });
const money = (n: string, label: string, extra: Partial<FieldDef> = {}): FieldDef => ({ name: n, label, type: "number", min: 0, max: 999999999999, ...extra });
const int = (n: string, label: string, min: number, max?: number, extra: Partial<FieldDef> = {}): FieldDef => ({ name: n, label, type: "number", integer: true, min, max, ...extra });
const currency = (extra: Partial<FieldDef> = {}): FieldDef => ({ name: "currency", label: "Currency (ISO code)", type: "text", size: 3, placeholder: "USD", ...extra });
const tags = (n: string, label: string, extra: Partial<FieldDef> = {}): FieldDef => ({ name: n, label, type: "tags", ...extra });
const kv = (n: string, label: string, extra: Partial<FieldDef> = {}): FieldDef => ({ name: n, label, type: "keyvalue", ...extra });
const rel = (n: string, label: string, relation: RelationSource, extra: Partial<FieldDef> = {}): FieldDef => ({ name: n, label, type: "relation", relation, ...extra });

const col = (key: string, label: string, sortKey?: string, render?: ColumnSpec["render"]): ColumnSpec => ({ key, label, sortKey, render });
const enumCol = (key: string, label: string, sortKey?: string): ColumnSpec => col(key, label, sortKey, (r) => (r[key] ? humanize(String(r[key])) : "—"));
const statusCol = (key: string, label: string): ColumnSpec => col(key, label, undefined, (r) => (r[key] ? <StatusBadge status={String(r[key])} /> : "—"));
const relCol = (key: string, label: string): ColumnSpec => col(key, label, undefined, (r) => displayValue(r[key]));

const PRIORITY = opts("primary", "high", "medium", "low");

const contacts: EntityConfig = {
  slug: "contacts",
  label: "Contact",
  plural: "Contacts",
  area: "contacts",
  tab: "contacts",
  title: personName,
  search: true,
  sorts: ["first_name", "created_at"],
  restorable: true,
  fields: [
    t("first_name", "First name", { required: true }),
    t("last_name", "Last name"),
    t("job_title", "Job title"),
    { name: "email", label: "Email", type: "email", maxLength: 254 },
    t("phone", "Phone", { maxLength: 50 }),
    { name: "roles", label: "Roles", type: "multiselect", options: opts("primary", "approval", "technical_escalation", "urgent", "campaign_updates", "billing", "other") },
    b("is_primary", "Primary contact"),
    t("preferred_channel", "Preferred channel"),
    t("preferred_hours", "Preferred hours"),
    b("receives_campaign_updates", "Receives campaign updates"),
    ta("notes", "Notes"),
  ],
  columns: [
    col("first_name", "Name", "first_name", (r) => personName(r)),
    col("job_title", "Job title"),
    col("email", "Email"),
    col("roles", "Roles", undefined, (r) => (Array.isArray(r.roles) ? (r.roles as string[]).map(humanize).join(", ") || "—" : "—")),
    col("is_primary", "Primary", undefined, (r) => (r.is_primary ? "Yes" : "No")),
  ],
};

const senders: EntityConfig = {
  slug: "senders",
  label: "Sender profile",
  plural: "Sender profiles",
  area: "senders",
  tab: "senders",
  title: personName,
  search: true,
  sorts: ["first_name", "created_at", "approval_status"],
  filters: [
    { key: "approval_status", label: "Approval", options: opts("pending", "approved", "rejected", "changes_requested") },
    { key: "status", label: "Status", options: opts("pending", "active", "inactive") },
  ],
  approval: true,
  restorable: true,
  fields: [
    t("first_name", "First name", { required: true, section: "Identity" }),
    t("last_name", "Last name"),
    t("display_name", "Display name"),
    t("job_title", "Job title"),
    { name: "email", label: "Email", type: "email", maxLength: 254 },
    t("phone", "Phone", { maxLength: 50 }),
    { name: "linkedin_url", label: "LinkedIn URL", type: "url", maxLength: 255 },
    t("brand", "Brand"),
    ta("bio", "Bio"),
    ta("email_signature", "Email signature"),
    tags("services_represented", "Services represented", { section: "Usage" }),
    b("attends_meetings", "Attends meetings"),
    b("name_usage_allowed", "Name may be used in outreach"),
    b("photo_usage_allowed", "Photo may be used in outreach"),
    ta("restrictions", "Restrictions"),
    { name: "status", label: "Status", type: "select", options: opts("pending", "active", "inactive") },
  ],
  columns: [
    col("first_name", "Name", "first_name", (r) => personName(r)),
    col("job_title", "Job title"),
    col("email", "Email"),
    statusCol("status", "Status"),
    col("authorizations", "Authorization", undefined, (r) => {
      const active = Array.isArray(r.authorizations) && (r.authorizations as { revoked_at?: string | null }[]).some((a) => !a.revoked_at);
      return active ? <StatusBadge status="approved" label="Recorded" /> : <StatusBadge status="pending" label="Missing" />;
    }),
  ],
};

const domains: EntityConfig = {
  slug: "domains",
  label: "Domain",
  plural: "Domains",
  area: "infrastructure",
  tab: "senders",
  title: (r) => String(r.domain ?? ""),
  search: true,
  sorts: ["domain", "type", "created_at"],
  filters: [{ key: "type", label: "Type", options: opts("primary", "secondary", "sending", "do_not_use") }],
  restorable: true,
  fields: [
    t("domain", "Domain", { required: true, placeholder: "example.com" }),
    { name: "type", label: "Type", type: "select", required: true, options: opts("primary", "secondary", "sending", "do_not_use") },
    { name: "status", label: "Status", type: "select", options: opts("pending", "verified", "in_use", "retired") },
    ta("notes", "Notes"),
  ],
  columns: [col("domain", "Domain", "domain"), enumCol("type", "Type", "type"), statusCol("status", "Status")],
};

const emailInfrastructure: EntityConfig = {
  slug: "email-infrastructure",
  label: "Email infrastructure",
  plural: "Email infrastructure",
  area: "infrastructure",
  tab: "senders",
  singleton: true,
  title: () => "Email infrastructure",
  columns: [],
  fields: [
    { name: "email_provider", label: "Email provider", type: "select", options: opts("google_workspace", "microsoft_365", "other"), section: "Setup" },
    t("email_provider_other", "Other provider"),
    ta("existing_infrastructure", "Existing infrastructure"),
    t("sending_platform", "Sending platform"),
    t("crm", "CRM"),
    b("previously_ran_cold_outreach", "Previously ran cold outreach", { section: "History" }),
    b("campaigns_currently_running", "Campaigns currently running"),
    ta("previous_deliverability_issues", "Previous deliverability issues"),
    ta("previous_tools", "Previous tools"),
    ta("what_worked", "What worked"),
    ta("what_did_not_work", "What did not work"),
    ta("domain_restrictions", "Domain restrictions", { section: "Restrictions" }),
    ta("sending_restrictions", "Sending restrictions"),
    b("has_existing_lead_lists", "Has existing lead lists"),
    b("has_existing_suppression_lists", "Has existing suppression lists"),
    ta("excluded_domains_or_inboxes", "Excluded domains or inboxes"),
    ta("notes", "Notes"),
    { name: "readiness_status", label: "Readiness status", type: "select", options: opts("pending", "in_progress", "ready", "blocked"), section: "Internal readiness" },
    ta("internal_readiness_notes", "Internal readiness notes"),
  ],
};

const services: EntityConfig = {
  slug: "services",
  label: "Service",
  plural: "Services",
  area: "services",
  tab: "services",
  title: name,
  search: true,
  sorts: ["name", "priority", "created_at", "position"],
  filters: [
    { key: "approval_status", label: "Approval", options: opts("pending", "approved", "rejected", "changes_requested") },
    { key: "status", label: "Status", options: opts("active", "inactive") },
  ],
  approval: true,
  orderable: true,
  restorable: true,
  fields: [
    t("name", "Name", { required: true, section: "Overview" }),
    t("category", "Category"),
    ta("description", "Description"),
    { name: "priority", label: "Priority", type: "select", options: PRIORITY },
    { name: "status", label: "Status", type: "select", options: opts("active", "inactive") },
    { name: "landing_url", label: "Landing page URL", type: "url", maxLength: 255 },
    ta("target_customers", "Target customers"),
    tags("industries", "Industries"),
    { name: "icp_profile_ids", label: "Linked ICP profiles", type: "relation-multi", relation: REL.icps, read: idsOf("icp_profiles") },
    ta("included", "Included", { section: "Scope" }),
    ta("excluded", "Excluded"),
    ta("deliverables", "Deliverables"),
    t("delivery_timeline", "Delivery timeline"),
    ta("engagement_process", "Engagement process"),
    ta("customer_resources", "Customer resources required"),
    currency({ section: "Pricing" }),
    money("starting_price", "Starting price"),
    money("average_project_value", "Average project value"),
    money("minimum_budget", "Minimum budget"),
    t("pricing_model", "Pricing model"),
    t("contract_length", "Contract length"),
    { name: "engagement_type", label: "Engagement type", type: "select", options: opts("recurring", "one_time", "both") },
    { name: "pricing_disclosure", label: "Pricing disclosure", type: "select", options: opts("never", "range_only", "starting_price", "full", "with_approval") },
    ta("discount_restrictions", "Discount restrictions"),
    ta("differentiators", "Differentiators"),
    {
      name: "outcomes",
      label: "Outcomes",
      type: "repeater",
      itemLabel: "outcome",
      maxItems: 50,
      section: "Outcomes and offers",
      itemFields: [
        { name: "horizon", label: "Horizon", type: "text", required: true, maxLength: 30, placeholder: "e.g. short_term" },
        { name: "description", label: "Description", type: "textarea", required: true, maxLength: 5000 },
      ],
    },
    {
      name: "offers",
      label: "Offers",
      type: "repeater",
      itemLabel: "offer",
      maxItems: 10,
      itemFields: [
        { name: "type", label: "Type", type: "text", required: true, maxLength: 30, placeholder: "e.g. free_audit" },
        { name: "description", label: "Description", type: "textarea", maxLength: TEXT },
        { name: "conditions", label: "Conditions", type: "textarea", maxLength: TEXT },
        { name: "is_active", label: "Active", type: "boolean" },
      ],
    },
  ],
  columns: [
    col("name", "Name", "name"),
    col("category", "Category"),
    enumCol("priority", "Priority", "priority"),
    statusCol("status", "Status"),
    relCol("icp_profiles", "ICPs"),
  ],
};

const icps: EntityConfig = {
  slug: "icps",
  label: "ICP profile",
  plural: "ICP profiles",
  area: "icp",
  tab: "icps",
  title: name,
  search: true,
  sorts: ["name", "priority", "created_at", "position"],
  filters: [{ key: "approval_status", label: "Approval", options: opts("pending", "approved", "rejected", "changes_requested") }],
  approval: true,
  orderable: true,
  restorable: true,
  fields: [
    t("name", "Name", { required: true, section: "Overview" }),
    ta("description", "Description"),
    { name: "priority", label: "Priority", type: "select", options: PRIORITY },
    t("business_model", "Business model"),
    t("company_maturity", "Company maturity"),
    { name: "service_ids", label: "Linked services", type: "relation-multi", relation: REL.services, read: idsOf("services") },
    int("employee_min", "Employees (min)", 0, undefined, { section: "Firmographics" }),
    int("employee_max", "Employees (max)", 0),
    currency(),
    money("revenue_min", "Revenue (min)"),
    money("revenue_max", "Revenue (max)"),
    money("minimum_budget", "Minimum budget"),
    tags("funding_stages", "Funding stages"),
    tags("ownership_types", "Ownership types"),
    tags("technologies", "Technologies"),
    tags("certifications", "Certifications"),
    ta("characteristics", "Characteristics"),
    tags("seniority_levels", "Seniority levels", { section: "People and pain points" }),
    tags("departments", "Departments"),
    tags("pain_points", "Pain points"),
    {
      name: "industries",
      label: "Industries",
      type: "repeater",
      itemLabel: "industry",
      section: "Targeting",
      itemFields: [
        { name: "name", label: "Industry", type: "text", required: true, maxLength: 255 },
        { name: "type", label: "Type", type: "select", required: true, options: opts("target", "sub", "exclude") },
      ],
    },
    {
      name: "locations",
      label: "Locations",
      type: "repeater",
      itemLabel: "location",
      itemFields: [
        { name: "type", label: "Type", type: "select", required: true, options: opts("country", "region", "city") },
        { name: "value", label: "Value", type: "text", required: true, maxLength: 255 },
        { name: "is_included", label: "Included (unchecked = excluded)", type: "boolean" },
      ],
    },
    {
      name: "job_titles",
      label: "Job titles",
      type: "repeater",
      itemLabel: "job title",
      itemFields: [
        { name: "title", label: "Title", type: "text", required: true, maxLength: 255 },
        { name: "category", label: "Category", type: "text", required: true, maxLength: 30, placeholder: "e.g. decision_maker" },
      ],
    },
    {
      name: "buying_signals",
      label: "Buying signals",
      type: "repeater",
      itemLabel: "signal",
      itemFields: [
        { name: "signal", label: "Signal", type: "text", required: true, maxLength: 255 },
        { name: "details", label: "Details", type: "textarea", maxLength: TEXT },
      ],
    },
    {
      name: "exclusions",
      label: "Exclusions",
      type: "repeater",
      itemLabel: "exclusion",
      itemFields: [
        { name: "type", label: "Type", type: "text", required: true, maxLength: 30, placeholder: "e.g. industry" },
        { name: "value", label: "Value", type: "text", required: true, maxLength: 500 },
      ],
    },
    kv("qualification", "Qualification details", { section: "Additional intelligence" }),
    kv("intelligence", "ICP intelligence"),
  ],
  columns: [col("name", "Name", "name"), enumCol("priority", "Priority", "priority"), col("business_model", "Business model"), relCol("services", "Services")],
};

const exampleCompanies: EntityConfig = {
  slug: "example-companies",
  label: "Example company",
  plural: "Example companies",
  area: "icp",
  tab: "icps",
  title: name,
  search: true,
  sorts: ["name", "created_at"],
  filters: [{ key: "icp_profile_id", label: "ICP", relation: REL.icps }],
  restorable: true,
  fields: [
    t("name", "Company name", { required: true }),
    t("website", "Website"),
    { name: "linkedin_url", label: "LinkedIn URL", type: "url", maxLength: 255 },
    rel("icp_profile_id", "ICP profile", REL.icps),
    rel("service_id", "Service", REL.services),
    ta("reason", "Why it is a good example"),
    ta("notes", "Notes"),
  ],
  columns: [col("name", "Company", "name"), col("website", "Website"), col("reason", "Reason", undefined, (r) => <span className="line-clamp-2 max-w-md">{displayValue(r.reason)}</span>)],
};

const CASE_STUDY_PERMISSIONS: [string, string][] = [
  ["use_customer_name", "Use customer name"],
  ["use_customer_logo", "Use customer logo"],
  ["mention_results", "Mention results"],
  ["share_documents", "Share documents"],
  ["share_testimonial", "Share testimonial"],
  ["share_with_prospects", "Share with prospects"],
  ["use_anonymized", "Use anonymized version"],
];

export const CASE_STUDY_VISIBILITIES = opts("public_approved", "private_approved", "anonymous_only", "internal_only", "pending_approval");
export const EXTERNAL_VISIBILITIES = ["public_approved", "private_approved", "anonymous_only"];

const caseStudies: EntityConfig = {
  slug: "case-studies",
  label: "Case study",
  plural: "Case studies",
  area: "case_studies",
  tab: "case-studies",
  title: (r) => String(r.title ?? ""),
  search: true,
  sorts: ["title", "created_at", "approval_status", "visibility"],
  filters: [
    { key: "approval_status", label: "Approval", options: opts("pending", "approved", "rejected", "changes_requested") },
    { key: "visibility", label: "Visibility", options: CASE_STUDY_VISIBILITIES },
  ],
  approval: true,
  restorable: true,
  fields: [
    t("title", "Title", { required: true, section: "Customer" }),
    t("customer_name", "Customer name"),
    t("customer_website", "Customer website"),
    { name: "customer_linkedin_url", label: "Customer LinkedIn URL", type: "url", maxLength: 255 },
    t("industry", "Industry"),
    t("company_size", "Company size"),
    { name: "service_ids", label: "Related services", type: "relation-multi", relation: REL.services, read: idsOf("services") },
    { name: "icp_profile_ids", label: "Related ICPs", type: "relation-multi", relation: REL.icps, read: idsOf("icp_profiles") },
    ta("initial_problem", "Initial problem", { section: "Story" }),
    ta("challenges", "Challenges"),
    ta("solution", "Solution"),
    ta("scope_of_work", "Scope of work"),
    ta("implementation_process", "Implementation process"),
    t("project_duration", "Project duration"),
    ta("short_term_outcomes", "Short-term outcomes"),
    ta("long_term_outcomes", "Long-term outcomes"),
    ta("testimonial", "Testimonial"),
    { name: "public_url", label: "Public URL", type: "url", maxLength: 255 },
    ta("additional_evidence", "Additional evidence"),
    {
      name: "results",
      label: "Results",
      type: "repeater",
      itemLabel: "result",
      maxItems: 50,
      section: "Results",
      itemFields: [
        { name: "metric_type", label: "Metric type", type: "text", required: true, maxLength: 30, placeholder: "e.g. revenue" },
        { name: "description", label: "Description", type: "textarea", required: true, maxLength: 5000 },
        { name: "is_estimate", label: "Estimate", type: "boolean" },
        { name: "approved_for_external_use", label: "Approved for external use", type: "boolean" },
      ],
    },
    ...CASE_STUDY_PERMISSIONS.map(([key, label], i) => b(`permissions.${key}`, label, i === 0 ? { section: "Usage permissions" } : {})),
    {
      name: "visibility",
      label: "Visibility",
      type: "select",
      options: CASE_STUDY_VISIBILITIES,
      section: "Visibility",
      description: "External visibilities (public, private, anonymous) are only available after the case study is approved.",
    },
    ta("internal_notes", "Internal notes"),
  ],
  columns: [col("title", "Title", "title"), col("customer_name", "Customer"), col("industry", "Industry"), enumCol("visibility", "Visibility", "visibility")],
};

const valueProps: EntityConfig = {
  slug: "value-propositions",
  label: "Value proposition",
  plural: "Value propositions",
  area: "messaging",
  tab: "value-props",
  title: name,
  search: true,
  sorts: ["name", "created_at"],
  filters: [{ key: "approval_status", label: "Approval", options: opts("pending", "approved", "rejected", "changes_requested") }],
  approval: true,
  restorable: true,
  fields: [
    t("name", "Name", { required: true }),
    rel("service_id", "Service", REL.services),
    rel("icp_profile_id", "ICP profile", REL.icps),
    ta("primary_value_proposition", "Primary value proposition"),
    ta("one_sentence_offer", "One-sentence offer"),
    kv("answers", "Supporting answers"),
  ],
  columns: [
    col("name", "Name", "name"),
    relCol("service", "Service"),
    relCol("icp_profile", "ICP"),
    col("one_sentence_offer", "Offer", undefined, (r) => <span className="line-clamp-2 max-w-md">{displayValue(r.one_sentence_offer)}</span>),
  ],
};

const messagingProfiles: EntityConfig = {
  slug: "messaging-profiles",
  label: "Messaging profile",
  plural: "Messaging profiles",
  area: "messaging",
  tab: "messaging",
  title: name,
  search: true,
  sorts: ["name", "created_at"],
  approval: true,
  restorable: true,
  fields: [
    t("name", "Name", { required: true }),
    t("tone", "Tone"),
    t("brand_voice", "Brand voice"),
    t("writing_style", "Writing style"),
    t("preferred_cta", "Preferred call to action"),
    kv("guidelines", "Guidelines"),
    kv("advanced", "Advanced preferences"),
  ],
  columns: [col("name", "Name", "name"), col("tone", "Tone"), col("brand_voice", "Brand voice"), col("preferred_cta", "Preferred CTA")],
};

const approvedClaims: EntityConfig = {
  slug: "approved-claims",
  label: "Claim",
  plural: "Claims",
  area: "messaging",
  tab: "messaging",
  title: (r) => String(r.claim ?? ""),
  search: true,
  sorts: ["created_at", "type"],
  filters: [
    { key: "type", label: "Type", options: opts("approved", "prohibited") },
    { key: "approval_status", label: "Approval", options: opts("pending", "approved", "rejected", "changes_requested") },
  ],
  approval: true,
  restorable: true,
  fields: [
    { name: "claim", label: "Claim", type: "textarea", required: true, maxLength: 5000 },
    { name: "type", label: "Type", type: "select", required: true, options: opts("approved", "prohibited") },
    t("origin", "Origin", { maxLength: 30 }),
    ta("context", "Context"),
    rel("case_study_id", "Supporting case study", REL.caseStudies),
  ],
  columns: [col("claim", "Claim", undefined, (r) => <span className="line-clamp-2 max-w-md">{displayValue(r.claim)}</span>), enumCol("type", "Type", "type"), col("origin", "Origin")],
};

const messagingRestrictions: EntityConfig = {
  slug: "messaging-restrictions",
  label: "Messaging restriction",
  plural: "Messaging restrictions",
  area: "messaging",
  tab: "messaging",
  title: (r) => String(r.value ?? ""),
  search: true,
  sorts: ["type", "created_at"],
  filters: [{ key: "type", label: "Type", options: opts("avoid_word", "restricted_term", "approved_term", "legal", "industry", "other") }],
  restorable: true,
  fields: [
    { name: "type", label: "Type", type: "select", required: true, options: opts("avoid_word", "restricted_term", "approved_term", "legal", "industry", "other") },
    { name: "value", label: "Value", type: "textarea", required: true, maxLength: 1000 },
    ta("notes", "Notes"),
  ],
  columns: [enumCol("type", "Type", "type"), col("value", "Value"), col("notes", "Notes", undefined, (r) => <span className="line-clamp-2 max-w-md">{displayValue(r.notes)}</span>)],
};

const HANDLING_METHODS = opts(
  "respond_independently",
  "guide_to_meeting",
  "share_information",
  "share_document",
  "ask_qualifying_questions",
  "schedule_follow_up",
  "forward_to_client",
  "request_approval",
  "close_conversation",
  "apply_suppression",
  "custom",
);

const replyScenarios: EntityConfig = {
  slug: "reply-scenarios",
  label: "Reply scenario",
  plural: "Reply scenarios",
  area: "reply_handling",
  tab: "reply-handling",
  title: (r) => String(r.title ?? ""),
  search: true,
  sorts: ["position", "title", "created_at"],
  filters: [
    { key: "approval_status", label: "Approval", options: opts("pending", "approved", "rejected", "changes_requested") },
    { key: "handling_method", label: "Handling", options: HANDLING_METHODS },
  ],
  approval: true,
  orderable: true,
  restorable: true,
  fields: [
    t("title", "Title", { required: true }),
    ta("example_message", "Example prospect message"),
    { name: "handling_method", label: "Handling method", type: "select", options: HANDLING_METHODS },
    ta("approved_response", "Approved response"),
    ta("instructions", "Instructions"),
    rel("service_id", "Service", REL.services),
    rel("icp_profile_id", "ICP profile", REL.icps),
    rel("escalation_contact_id", "Escalation contact", REL.escalation),
    t("escalation_contact_text", "Escalation contact (free text)"),
    t("follow_up_timing", "Follow-up timing"),
  ],
  columns: [
    col("title", "Scenario", "title", (r) => (
      <span>
        {String(r.title ?? "")}
        {r.template && (r.template as { is_essential?: boolean }).is_essential ? <span className="ml-2 text-xs text-muted-foreground">(essential)</span> : null}
      </span>
    )),
    enumCol("handling_method", "Handling"),
    relCol("escalation_contact", "Escalation"),
  ],
};

const meetingScenarios: EntityConfig = {
  slug: "meeting-scenarios",
  label: "Meeting scenario",
  plural: "Meeting scenarios",
  area: "calendars",
  tab: "reply-handling",
  title: (r) => String(r.title ?? ""),
  search: true,
  sorts: ["position", "title"],
  filters: [{ key: "approval_status", label: "Approval", options: opts("pending", "approved", "rejected", "changes_requested") }],
  approval: true,
  orderable: true,
  restorable: true,
  fields: [
    t("title", "Title", { required: true }),
    t("handling_method", "Handling method"),
    ta("instructions", "Instructions"),
    t("escalation_contact_text", "Escalation contact"),
  ],
  columns: [col("title", "Scenario", "title"), enumCol("handling_method", "Handling"), col("escalation_contact_text", "Escalation")],
};

const faqs: EntityConfig = {
  slug: "faqs",
  label: "FAQ",
  plural: "FAQs",
  area: "reply_handling",
  tab: "faqs",
  title: (r) => String(r.question ?? ""),
  search: true,
  sorts: ["category", "created_at", "position"],
  filters: [
    { key: "approval_status", label: "Approval", options: opts("pending", "approved", "rejected", "changes_requested") },
    { key: "visibility", label: "Visibility", options: opts("internal", "external") },
  ],
  approval: true,
  orderable: true,
  restorable: true,
  fields: [
    { name: "question", label: "Question", type: "textarea", required: true, maxLength: 5000 },
    ta("answer", "Answer"),
    t("category", "Category"),
    rel("service_id", "Service", REL.services),
    rel("icp_profile_id", "ICP profile", REL.icps),
    { name: "visibility", label: "Visibility", type: "select", options: opts("internal", "external") },
    ta("notes", "Notes"),
  ],
  columns: [
    col("question", "Question", undefined, (r) => <span className="line-clamp-2 max-w-md">{displayValue(r.question)}</span>),
    col("category", "Category", "category"),
    enumCol("visibility", "Visibility"),
  ],
};

const escalationContacts: EntityConfig = {
  slug: "escalation-contacts",
  label: "Escalation contact",
  plural: "Escalation contacts",
  area: "reply_handling",
  tab: "reply-handling",
  title: name,
  search: true,
  sorts: ["type", "name"],
  filters: [{ key: "type", label: "Type", options: opts("technical", "commercial", "urgent", "reply_handler", "other") }],
  restorable: true,
  fields: [
    { name: "type", label: "Type", type: "select", required: true, options: opts("technical", "commercial", "urgent", "reply_handler", "other") },
    t("name", "Name", { required: true }),
    { name: "email", label: "Email", type: "email", maxLength: 254 },
    t("phone", "Phone", { maxLength: 50 }),
    rel("client_contact_id", "Linked client contact", REL.contacts),
    ta("notes", "Notes"),
  ],
  columns: [enumCol("type", "Type", "type"), col("name", "Name", "name"), col("email", "Email"), col("phone", "Phone")],
};

const replySettings: EntityConfig = {
  slug: "reply-settings",
  label: "Reply-handling settings",
  plural: "Reply-handling settings",
  area: "reply_handling",
  tab: "reply-handling",
  singleton: true,
  title: () => "Reply-handling settings",
  columns: [],
  fields: [
    kv("settings", "General reply-handling preferences", {
      description: "Preferences captured from the client form (e.g. response authority, tone, escalation rules). Edit values or add new ones.",
    }),
  ],
};

const meetingHosts: EntityConfig = {
  slug: "meeting-hosts",
  label: "Meeting host",
  plural: "Meeting hosts",
  area: "calendars",
  tab: "calendars",
  title: name,
  search: true,
  sorts: ["name", "created_at"],
  restorable: true,
  fields: [
    t("name", "Name", { required: true }),
    { name: "email", label: "Email", type: "email", maxLength: 254 },
    t("job_title", "Job title"),
    rel("client_contact_id", "Linked client contact", REL.contacts),
    rel("sender_profile_id", "Linked sender profile", REL.senders),
    b("is_active", "Active"),
  ],
  columns: [col("name", "Name", "name"), col("email", "Email"), col("job_title", "Job title"), col("is_active", "Active", undefined, (r) => (r.is_active ? "Yes" : "No"))],
};

const DAYS = [
  { value: "mon", label: "Monday" },
  { value: "tue", label: "Tuesday" },
  { value: "wed", label: "Wednesday" },
  { value: "thu", label: "Thursday" },
  { value: "fri", label: "Friday" },
  { value: "sat", label: "Saturday" },
  { value: "sun", label: "Sunday" },
];

const meetingPreferences: EntityConfig = {
  slug: "meeting-preferences",
  label: "Meeting preference",
  plural: "Meeting preferences",
  area: "calendars",
  tab: "calendars",
  title: (r) => String((r.meeting_host as { name?: string } | null)?.name ?? r.host_name ?? "Meeting preferences"),
  sorts: ["created_at"],
  restorable: true,
  fields: [
    rel("meeting_host_id", "Meeting host", REL.hosts),
    t("host_name", "Host name (if not a saved host)"),
    { name: "host_email", label: "Host email", type: "email", maxLength: 254 },
    int("duration_minutes", "Duration (minutes)", 5, 480),
    t("platform", "Meeting platform"),
    t("timezone", "Timezone", { placeholder: "e.g. Europe/London", description: "IANA timezone name." }),
    { name: "available_days", label: "Available days", type: "multiselect", options: DAYS },
    t("preferred_hours", "Preferred hours"),
    int("minimum_notice_hours", "Minimum notice (hours)", 0, 720),
    int("max_per_day", "Max meetings per day", 0, 100),
    int("max_per_week", "Max meetings per week", 0, 500),
    int("buffer_minutes", "Buffer (minutes)", 0, 240),
    b("allow_same_day", "Allow same-day meetings"),
    b("allow_weekends", "Allow weekends"),
    kv("details", "Additional details"),
  ],
  columns: [
    col("meeting_host", "Host", undefined, (r) => String((r.meeting_host as { name?: string } | null)?.name ?? r.host_name ?? "—")),
    col("duration_minutes", "Duration", undefined, (r) => (r.duration_minutes ? `${r.duration_minutes} min` : "—")),
    col("timezone", "Timezone"),
    col("available_days", "Days", undefined, (r) => (Array.isArray(r.available_days) ? (r.available_days as string[]).map((d) => humanize(d)).join(", ") || "—" : "—")),
  ],
};

const qualificationRules: EntityConfig = {
  slug: "qualification-rules",
  label: "Qualification rule",
  plural: "Qualification rules",
  area: "qualification",
  tab: "qualification",
  title: name,
  search: true,
  sorts: ["name", "created_at"],
  filters: [{ key: "approval_status", label: "Approval", options: opts("pending", "approved", "rejected", "changes_requested") }],
  approval: true,
  restorable: true,
  fields: [
    t("name", "Name", { required: true }),
    rel("service_id", "Service", REL.services),
    rel("icp_profile_id", "ICP profile", REL.icps),
    ta("qualified_definition", "What counts as a qualified meeting"),
    t("minimum_company_size", "Minimum company size"),
    currency(),
    money("minimum_budget", "Minimum budget"),
    b("requires_purchasing_authority", "Requires purchasing authority"),
    b("requires_immediate_need", "Requires immediate need"),
    b("exploratory_acceptable", "Exploratory conversations acceptable"),
    b("influencers_acceptable", "Influencers acceptable"),
    b("non_decision_makers_acceptable", "Non-decision-makers acceptable"),
    kv("details", "Additional details"),
  ],
  columns: [col("name", "Name", "name"), relCol("service", "Service"), relCol("icp_profile", "ICP"), col("minimum_company_size", "Min. company size")],
};

const ROUTING_ATTRIBUTES = opts("industry", "country", "region", "company_size", "employee_count", "service", "icp", "seniority", "job_title", "deal_size");
const ROUTING_OPERATORS = opts("equals", "not_equals", "contains", "in", "greater_than", "less_than");

const routingRules: EntityConfig = {
  slug: "routing-rules",
  label: "Routing rule",
  plural: "Routing rules",
  area: "calendars",
  tab: "qualification",
  title: name,
  sorts: ["priority", "name"],
  restorable: true,
  fields: [
    t("name", "Name", { required: true }),
    int("priority", "Priority (lower runs first)", 0, 10000),
    { name: "match", label: "Match", type: "select", options: [{ value: "all", label: "All conditions" }, { value: "any", label: "Any condition" }] },
    {
      name: "conditions",
      label: "Conditions",
      type: "repeater",
      itemLabel: "condition",
      maxItems: 20,
      itemFields: [
        { name: "attribute", label: "Attribute", type: "select", required: true, options: ROUTING_ATTRIBUTES },
        { name: "operator", label: "Operator", type: "select", required: true, options: ROUTING_OPERATORS },
        { name: "value", label: "Value", type: "text", required: true, maxLength: 1000 },
      ],
    },
    rel("target_connection_id", "Target calendar", REL.calendars),
    rel("target_host_id", "Target host", REL.hosts),
    rel("fallback_connection_id", "Fallback calendar", REL.calendars),
    b("is_fallback_rule", "Fallback rule (used when nothing else matches)"),
    b("is_enabled", "Enabled"),
  ],
  columns: [
    col("priority", "Priority", "priority"),
    col("name", "Name", "name"),
    col("conditions", "Conditions", undefined, (r) => (Array.isArray(r.conditions) ? `${(r.conditions as unknown[]).length} (${r.match ?? "all"})` : "—")),
    col("target_connection", "Target", undefined, (r) => String((r.target_connection as { display_name?: string } | null)?.display_name ?? (r.target_host as { name?: string } | null)?.name ?? "—")),
    col("is_enabled", "Enabled", undefined, (r) => (r.is_enabled ? "Yes" : "No")),
  ],
};

export const ENTITIES: Record<string, EntityConfig> = Object.fromEntries(
  [
    contacts,
    senders,
    domains,
    emailInfrastructure,
    services,
    icps,
    exampleCompanies,
    caseStudies,
    valueProps,
    messagingProfiles,
    approvedClaims,
    messagingRestrictions,
    replyScenarios,
    meetingScenarios,
    faqs,
    escalationContacts,
    replySettings,
    meetingHosts,
    meetingPreferences,
    qualificationRules,
    routingRules,
  ].map((e) => [e.slug, e]),
);

export function entity(slug: string): EntityConfig {
  const e = ENTITIES[slug];
  if (!e) throw new Error(`Unknown entity ${slug}`);
  return e;
}

export function updatedColumn(): ColumnSpec {
  return col("updated_at", "Updated", undefined, (r: RecordRow) => formatDate(r.updated_at));
}
