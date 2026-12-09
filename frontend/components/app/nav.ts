import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Ban,
  BookOpen,
  Building2,
  CalendarDays,
  ClipboardCheck,
  Download,
  FileText,
  FolderOpen,
  LayoutDashboard,
  MessageSquareReply,
  MessagesSquare,
  Package,
  Settings,
  Target,
  UserRound,
  Users,
} from "lucide-react";

export type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  /** Shown when the user holds any of these permissions (empty = always). */
  permissions: string[];
};

export const NAV_SECTIONS: { label: string; items: NavItem[] }[] = [
  {
    label: "Workspace",
    items: [
      { title: "Overview", href: "/admin", icon: LayoutDashboard, permissions: [] },
      { title: "Clients", href: "/admin/clients", icon: Building2, permissions: ["clients.view", "clients.view_all"] },
      { title: "Submissions", href: "/admin/submissions", icon: ClipboardCheck, permissions: ["submissions.view"] },
      { title: "Form Builder", href: "/admin/form-builder", icon: FileText, permissions: ["templates.manage"] },
    ],
  },
  {
    label: "Campaign data",
    items: [
      { title: "Sender Profiles", href: "/admin/senders", icon: UserRound, permissions: ["senders.view"] },
      { title: "ICP Management", href: "/admin/icps", icon: Target, permissions: ["icp.view"] },
      { title: "Services & Offers", href: "/admin/services", icon: Package, permissions: ["services.view"] },
      { title: "Blocklists", href: "/admin/blocklists", icon: Ban, permissions: ["blocklists.view"] },
      { title: "Case Studies", href: "/admin/case-studies", icon: BookOpen, permissions: ["case_studies.view"] },
      { title: "Messaging", href: "/admin/messaging", icon: MessagesSquare, permissions: ["messaging.view"] },
      { title: "Reply Handling", href: "/admin/reply-handling", icon: MessageSquareReply, permissions: ["reply_handling.view"] },
      { title: "Calendar Integrations", href: "/admin/calendars", icon: CalendarDays, permissions: ["calendars.view"] },
      { title: "Files", href: "/admin/files", icon: FolderOpen, permissions: ["files.view"] },
    ],
  },
  {
    label: "Administration",
    items: [
      { title: "Exports", href: "/admin/exports", icon: Download, permissions: ["exports.create", "exports.manage"] },
      { title: "Activity Logs", href: "/admin/activity", icon: Activity, permissions: ["audit.view"] },
      { title: "Team Management", href: "/admin/team", icon: Users, permissions: ["team.manage", "roles.manage"] },
      { title: "Settings", href: "/admin/settings", icon: Settings, permissions: ["settings.manage", "integrations.manage", "readiness.manage"] },
    ],
  },
];
