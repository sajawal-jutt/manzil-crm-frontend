import type { Permissions } from "@/lib/api";

/**
 * `icon` is a file in /public/icons. An item without `href` has no screen yet and renders disabled.
 * `permission` hides the item from roles without it; the screen's API refuses them anyway.
 */
export type NavItem = { label: string; icon: string; href?: string; permission?: string };

export type NavSection = { label: string; items: NavItem[] };

export const NAV_SECTIONS: NavSection[] = [
  { label: "Dashboard", items: [{ label: "Dashboard", icon: "dashboard", href: "/dashboard" }] },
  {
    label: "Clients & Leads",
    items: [
      { label: "Clients", icon: "clients", href: "/customers", permission: "customers.view" },
      { label: "Leads", icon: "leads", href: "/leads", permission: "leads.view" },
      { label: "Todos", icon: "todos", href: "/today", permission: "leads.view" },
      { label: "Tasks", icon: "tasks", href: "/tasks", permission: "leads.view" },
      { label: "Pipeline", icon: "pipeline", href: "/pipeline", permission: "leads.view" },
      { label: "Sales Dispute", icon: "dispute", href: "/sales-disputes", permission: "disputes.view" },
    ],
  },
  {
    label: "Projects & Inventory",
    items: [
      { label: "Projects", icon: "projects", href: "/projects" },
      { label: "Resale Inventory", icon: "inventory", href: "/inventory" },
      { label: "Partner Inventory", icon: "inventory", href: "/partner-inventory" },
      { label: "Locations", icon: "locations", href: "/locations" },
    ],
  },
  {
    label: "Staff",
    items: [
      { label: "Staff", icon: "staff", href: "/team" },
      { label: "Teams", icon: "teams", href: "/teams" },
      { label: "Roles", icon: "roles", href: "/roles", permission: "roles.manage" },
    ],
  },
  { label: "Management", items: [{ label: "Management", icon: "management", href: "/management", permission: "approvals.view" }] },
  // Open to all staff: without reports.view they get only their own staff reports.
  { label: "Reports", items: [{ label: "Reports", icon: "reports", href: "/reports" }] },
  { label: "Accounts", items: [{ label: "Accounts", icon: "accounts", href: "/accounts", permission: "payments.view" }] },
  // The test chat page is kept out of git, so it only exists on a dev machine.
  ...(process.env.NODE_ENV === "development"
    ? [{ label: "Chatbot", items: [{ label: "Test Chat", icon: "whatsapp", href: "/chatbot", permission: "settings.manage" }] } as NavSection]
    : []),
];

/** The sections and items this member's role can reach. Nothing gated shows until access has loaded. */
export function visibleSections(permissions: Permissions | undefined): NavSection[] {
  return NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => !item.permission || Boolean(permissions?.[item.permission])),
  })).filter((section) => section.items.length > 0);
}

export const HELP_ITEM: NavItem = { label: "Help Center", icon: "help-center", href: "/help" };

/** Screens that aren't in the menu. The most specific matching path decides. */
const OTHER_PAGES: { path: string; permission?: string }[] = [
  { path: "/customers/new", permission: "customers.create" },
  { path: "/customers/*/edit", permission: "customers.edit" },
  { path: "/help" },
  { path: "/settings" },
];

/** What a screen needs before it opens: `permission` is unset when it is open to all staff. Null for a screen with no rule. */
export function pageRule(pathname: string): { permission?: string } | null {
  const matches = (path: string) => {
    const wanted = path.split("/");
    const actual = pathname.split("/");
    return wanted.length <= actual.length && wanted.every((part, i) => part === "*" || part === actual[i]);
  };
  const pages = [
    ...NAV_SECTIONS.flatMap((section) =>
      section.items.flatMap((item) => (item.href ? [{ path: item.href, permission: item.permission }] : [])),
    ),
    ...OTHER_PAGES,
  ];
  const [rule] = pages.filter((page) => matches(page.path)).sort((a, b) => b.path.split("/").length - a.path.split("/").length);
  return rule ?? null;
}

export function isActivePath(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function findActiveSection(pathname: string) {
  return NAV_SECTIONS.find((section) =>
    section.items.some((item) => item.href && isActivePath(pathname, item.href)),
  );
}

export function sectionHref(section: NavSection) {
  return section.items.find((item) => item.href)?.href;
}
