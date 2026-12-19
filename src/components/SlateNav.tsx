"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";

const PAGES = [["", "Creator team"], ["/brand-team", "Brand team"], ["/brand", "Brand’s page"]];

/** The same deal, as each team sees it. A real agency would use logins. */
export function SlateNav() {
  const { id } = useParams<{ id: string }>();
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Slate">
      <ul className="wrap">
        {PAGES.map(([end, name]) => {
          const href = `/campaigns/${id}${end}`;
          return <li key={end}><Link href={href} aria-current={path === href ? "page" : undefined}>{name}</Link></li>;
        })}
      </ul>
    </nav>
  );
}
