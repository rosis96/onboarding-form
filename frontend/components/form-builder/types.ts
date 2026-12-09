import type { LucideIcon } from "lucide-react";
import {
  AlignLeft,
  ArrowLeftRight,
  Ban,
  Calendar,
  CircleDot,
  ClipboardPaste,
  Clock,
  DollarSign,
  FileSpreadsheet,
  FileText,
  Files,
  Globe,
  Hash,
  Heading,
  Image,
  Info,
  Link,
  Link2,
  List,
  ListChecks,
  Mail,
  MessagesSquare,
  Paperclip,
  Phone,
  Plug,
  Repeat,
  ShieldCheck,
  SquareCheck,
  Tags,
  ToggleLeft,
  Type,
  Workflow,
  Earth,
} from "lucide-react";
import type { FieldType, FormKind, FormSchema } from "@/lib/types";

/* ---------------- API shapes (FormTemplateController::present / presentVersion) ---------------- */

export type TemplateVersion = {
  id: string;
  version_number: number;
  status: "draft" | "published" | "superseded" | string;
  client_id: string | null;
  notes: string | null;
  published_at: string | null;
  created_at: string | null;
  updated_at: string | null;
  instances_count?: number | null;
  schema: FormSchema | null;
};

export type TemplateSummary = {
  id: string;
  name: string;
  slug: string;
  kind: FormKind;
  description: string | null;
  status: "active" | "archived" | string;
  is_default: boolean;
  published_version: TemplateVersion | null;
  draft_version: TemplateVersion | null;
  instances_count: number;
  updated_at: string | null;
};

export type TemplateDetail = TemplateSummary & {
  versions?: TemplateVersion[];
  client_overrides?: (TemplateVersion & { client: { id: string; company_name: string } | null })[];
};

export type ScenarioTemplate = { id: string; kind: string; title?: string; name?: string; is_essential?: boolean };

export type BuilderMeta = {
  field_types: string[];
  operators: string[];
  scenario_templates: ScenarioTemplate[];
};

/* ---------------- Catalogue ---------------- */

export type FieldTypeInfo = { type: FieldType; label: string; icon: LucideIcon; description: string };

export const FIELD_CATEGORIES: { label: string; types: FieldTypeInfo[] }[] = [
  {
    label: "Text",
    types: [
      { type: "short_text", label: "Short text", icon: Type, description: "A single line of text." },
      { type: "long_text", label: "Long text", icon: AlignLeft, description: "A paragraph answer." },
      { type: "rich_text", label: "Rich text", icon: FileText, description: "Longer formatted notes (plain text with line breaks)." },
      { type: "email", label: "Email", icon: Mail, description: "A validated email address." },
      { type: "phone", label: "Phone", icon: Phone, description: "A phone number." },
      { type: "url", label: "URL", icon: Link, description: "A web address." },
      { type: "paste", label: "Copy and paste", icon: ClipboardPaste, description: "A large box for pasted content." },
    ],
  },
  {
    label: "Numbers",
    types: [
      { type: "number", label: "Number", icon: Hash, description: "A numeric value." },
      { type: "currency", label: "Currency", icon: DollarSign, description: "An amount of money." },
      { type: "numeric_range", label: "Numeric range", icon: ArrowLeftRight, description: "A minimum and maximum." },
    ],
  },
  {
    label: "Date and place",
    types: [
      { type: "date", label: "Date", icon: Calendar, description: "A calendar date." },
      { type: "time", label: "Time", icon: Clock, description: "A time of day." },
      { type: "country", label: "Country", icon: Earth, description: "Country selector." },
      { type: "timezone", label: "Time zone", icon: Globe, description: "Time zone selector." },
    ],
  },
  {
    label: "Choice",
    types: [
      { type: "select", label: "Dropdown", icon: List, description: "Pick one option from a list." },
      { type: "multi_select", label: "Multi-select", icon: ListChecks, description: "Pick several options from a list." },
      { type: "radio", label: "Radio buttons", icon: CircleDot, description: "Pick one visible option." },
      { type: "checkboxes", label: "Checkboxes", icon: SquareCheck, description: "Pick several visible options." },
      { type: "yes_no", label: "Yes / No", icon: CircleDot, description: "Yes, no and optionally unsure." },
      { type: "toggle", label: "Toggle", icon: ToggleLeft, description: "An on/off switch." },
      { type: "tags", label: "Tags", icon: Tags, description: "Free-form list of short values." },
    ],
  },
  {
    label: "Files",
    types: [
      { type: "file", label: "File upload", icon: Paperclip, description: "One file." },
      { type: "files", label: "Multiple files", icon: Files, description: "Several files." },
      { type: "image", label: "Image upload", icon: Image, description: "An image such as a logo." },
      { type: "csv_upload", label: "CSV upload", icon: FileSpreadsheet, description: "Import rows into a repeatable group." },
    ],
  },
  {
    label: "Groups",
    types: [
      { type: "repeatable_group", label: "Repeatable group", icon: Repeat, description: "A set of fields answered many times." },
      { type: "qa_group", label: "Question and answer group", icon: MessagesSquare, description: "A list of question/answer pairs." },
      { type: "scenario_set", label: "Scenario set", icon: Workflow, description: "What-if scenarios from the scenario library." },
    ],
  },
  {
    label: "Content",
    types: [
      { type: "heading", label: "Section heading", icon: Heading, description: "A sub-heading inside a section." },
      { type: "info", label: "Information block", icon: Info, description: "Explanatory text. Holds no answer." },
      { type: "consent", label: "Consent checkbox", icon: ShieldCheck, description: "An explicit confirmation." },
    ],
  },
  {
    label: "Secure and linked",
    types: [
      { type: "integration", label: "Integration connection", icon: Plug, description: "Secure calendar connection component." },
      { type: "blocklist", label: "Blocklist manager", icon: Ban, description: "Secure blocklist upload component." },
      { type: "reference", label: "Reference", icon: Link2, description: "Pick items from a repeatable group." },
    ],
  },
];

export const FIELD_TYPE_INFO: Record<string, FieldTypeInfo> = Object.fromEntries(
  FIELD_CATEGORIES.flatMap((c) => c.types).map((t) => [t.type, t]),
);

export function typeLabel(type: string): string {
  return FIELD_TYPE_INFO[type]?.label ?? type;
}

export const TEXT_TYPES: FieldType[] = ["short_text", "long_text", "rich_text", "email", "phone", "url", "paste"];
export const NUMERIC_TYPES: FieldType[] = ["number", "currency", "numeric_range"];
export const OPTION_TYPES: FieldType[] = ["select", "multi_select", "radio", "checkboxes"];
export const MULTI_TYPES: FieldType[] = ["multi_select", "checkboxes", "tags"];
export const FILE_TYPES: FieldType[] = ["file", "files", "image", "csv_upload"];
export const GROUP_TYPES: FieldType[] = ["repeatable_group", "qa_group", "scenario_set"];
export const DISPLAY_TYPES: FieldType[] = ["heading", "info"];
export const COMPONENT_TYPES: FieldType[] = ["integration", "blocklist"];
/** Types that cannot live inside a repeatable group (FormSchemaManager::normalizeField). */
export const NOT_NESTABLE: FieldType[] = [...GROUP_TYPES, "integration", "blocklist"];

export function holdsValue(type: string): boolean {
  return !DISPLAY_TYPES.includes(type as FieldType) && !COMPONENT_TYPES.includes(type as FieldType);
}

/** Entities accepted by FormSchemaManager::ENTITIES. The meta endpoint does not expose them. */
export const ENTITIES = [
  "client",
  "client_contacts",
  "sender_profiles",
  "client_domains",
  "email_infrastructure",
  "services",
  "icp_profiles",
  "icp_example_companies",
  "case_studies",
  "value_propositions",
  "messaging_profile",
  "client_reply_scenarios",
  "meeting_scenarios",
  "client_faqs",
  "escalation_contacts",
  "reply_handling_settings",
  "meeting_hosts",
  "meeting_preferences",
  "meeting_qualification_rules",
  "approved_claims",
  "messaging_restrictions",
] as const;

/** Departments used by the seeded templates; admins can add others. */
export const KNOWN_DEPARTMENTS = ["account_management", "copywriting", "lead_research", "reply_handling", "infrastructure"];

/** File extensions the normaliser keeps in validation.accept. */
export const ACCEPT_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "pdf", "csv", "xlsx", "docx", "pptx", "txt", "zip"];

export const INTEGRATION_PROVIDERS = ["calendly", "google", "microsoft", "manual"];

export const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "NZD", "CHF", "SEK", "NOK", "DKK", "SGD", "INR", "JPY", "ZAR", "AED"];

export const OPERATOR_LABELS: Record<string, string> = {
  equals: "equals",
  not_equals: "does not equal",
  contains: "contains",
  not_contains: "does not contain",
  greater_than: "is greater than",
  less_than: "is less than",
  is_empty: "is empty",
  is_not_empty: "is not empty",
  includes_option: "includes option",
};

export const KEY_PATTERN = /^[a-z][a-z0-9_]{0,99}$/;
export const ATTRIBUTE_PATTERN = /^[a-z][a-z0-9_.|]{0,99}$/;
