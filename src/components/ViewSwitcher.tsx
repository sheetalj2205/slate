"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";

const VIEWS = [["", "Creator team"], ["/brand-team", "Brand team"], ["/brand", "The brand"], ["/phone", "Creator phone"]];

/** For the demo: the same live campaign, as each person sees it. A real agency would use logins. */
export function ViewSwitcher() {
  const { id } = useParams<{ id: string }>();
  const path = usePathname();
  return (
    <nav className="views" aria-label="Demo: view this campaign as">
      <div className="wrap">
        <span className="label" aria-hidden="true">Demo: view as</span>
        <ul>
          {VIEWS.map(([end, name]) => {
            const href = `/campaigns/${id}${end}`;
            return <li key={end}><Link className="label" href={href} aria-current={path === href ? "page" : undefined}>{name}</Link></li>;
          })}
        </ul>
      </div>
    </nav>
  );
}
