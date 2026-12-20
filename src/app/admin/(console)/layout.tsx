"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { DeskiLogo } from "@/components/deski-logo";

const links = [
  ["/admin/dashboard", "Dashboard"],
  ["/admin/inquiries", "Inquiries"],
  ["/admin/executions", "Executions"],
  ["/admin/proposals", "Proposals"],
  ["/admin/settings", "Settings"],
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.push("/admin/login");
    router.refresh();
  }

  return (
    <div className="admin-shell">
      <aside className="side">
        <div><DeskiLogo href="/admin/dashboard" compact tone="dark" /></div>
        <p className="side-label">Operations</p>
        <nav aria-label="Admin navigation">
          {links.map(([href, label]) => (
            <Link key={href} href={href} prefetch className={path.startsWith(href) ? "active" : ""}>
              {label}
            </Link>
          ))}
        </nav>
        <div className="side-foot">deski<br />Inquiry operations console</div>
        <button className="side-signout" onClick={() => void logout()}>Sign out →</button>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
