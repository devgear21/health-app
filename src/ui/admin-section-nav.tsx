"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import type { AdminSection } from "@/server/services/admin-sections";

/** One strip across every admin and reviewer screen, so each section is a tap from any other. */
export function AdminSectionNav({ sections }: { sections: AdminSection[] }) {
  const pathname = usePathname();
  if (sections.length < 2) return null;
  return <nav className="admin-sections" aria-label="Group admin">
    {sections.map((section) => <Link key={section.href} href={section.href} aria-current={pathname.startsWith(section.href) ? "page" : undefined}>{section.label}</Link>)}
  </nav>;
}
