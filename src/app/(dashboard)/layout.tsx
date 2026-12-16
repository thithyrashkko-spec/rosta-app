import Link from "next/link";
import { auth } from "@/lib/auth";
import { Providers } from "@/components/providers";
import { SignOutButton } from "@/components/sign-out-button";

type NavItem = { href: string; label: string; badge?: string };

// Staff only see the rota.
const STAFF_NAV: NavItem[] = [
  { href: "/rota", label: "Rota" },
  { href: "/rota/sheet", label: "Rota sheet" },
  { href: "/leave-calendar", label: "Leave calendar" },
];

// Admins see the rota, stats, and all management screens.
const ADMIN_NAV: NavItem[] = [
  { href: "/rota", label: "Rota" },
  { href: "/rota/sheet", label: "Rota sheet" },
  { href: "/reports", label: "Stats" },
  { href: "/staff", label: "Staff" },
  { href: "/requests", label: "Requests" },
  { href: "/exchanges", label: "Exchanges" },
  { href: "/duty-codes", label: "Duty codes" },
  { href: "/leave", label: "Leave" },
  { href: "/holidays", label: "Holidays" },
  { href: "/smart-roster", label: "Smart Roster", badge: "Beta" },
  { href: "/users", label: "Users" },
  { href: "/settings", label: "Settings" },
  { href: "/import", label: "Import from Excel" },
  { href: "/import/records", label: "Import records" },
  { href: "/import/leave", label: "Import leave" },
  { href: "/leave-calendar", label: "Leave calendar" },
  { href: "/records", label: "Records" },
];

const linkClass =
  "flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-gray-700 hover:bg-gray-100";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  const isAdmin = (session?.user as any)?.role === "ADMIN";
  const nav = isAdmin ? ADMIN_NAV : STAFF_NAV;

  return (
    <Providers>
      <div className="flex min-h-screen">
        <aside className="w-56 shrink-0 border-r border-border bg-white px-4 py-6 print:hidden">
          <div className="mb-8 px-2 text-lg font-semibold">Rota</div>
          <nav className="space-y-1">
            {nav.map((item) => (
              <Link key={item.href} href={item.href} className={linkClass}>
                {item.label}
                {item.badge && (
                  <span className="rounded bg-amber-100 px-1 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700">
                    {item.badge}
                  </span>
                )}
              </Link>
            ))}
          </nav>

          <div className="mt-10 border-t border-border pt-4 px-2 text-xs text-gray-500">
            <div className="mb-1 font-medium text-gray-700">
              {session?.user?.name}
            </div>
            <div className="mb-3">{(session?.user as any)?.role}</div>
            <SignOutButton />
          </div>
        </aside>

        <main className="flex-1 p-8 print:p-0">{children}</main>
      </div>
    </Providers>
  );
}
