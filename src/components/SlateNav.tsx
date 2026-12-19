"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useEffect } from "react";
import type { BrandTeamView, BrandView } from "@/contracts";
import { usePolled } from "./usePolled";

const PAGES = [["", "Creator team"], ["/brand-team", "Brand team"], ["/brand", "Brand’s page"]];

/** What each tab shows, boiled down to a fingerprint. Only brand-safe views: these pages also sit above brand views. */
function fingerprints(team: BrandTeamView | undefined, page: BrandView | null | undefined): Record<string, string> | null {
  if (!team || page === undefined) return null;
  const { generatedAt: _at, ...teamNow } = team;
  void _at;
  const teamPrint = JSON.stringify(teamNow);
  return { "": teamPrint, "/brand-team": teamPrint, "/brand": JSON.stringify(page) };
}
const storeKey = (id: string, end: string) => `slate-seen:${id}:${end}`;
function seenPrint(id: string, end: string): string | null {
  try {
    return window.localStorage.getItem(storeKey(id, end));
  } catch {
    return null;
  }
}

/** The same deal, as each team sees it. A tab gets a dot when something changed there since you last looked. */
export function SlateNav() {
  const { id } = useParams<{ id: string }>();
  const path = usePathname();
  const { data: team } = usePolled<BrandTeamView>(`/api/campaigns/${id}/brand-team`);
  const { data: page } = usePolled<BrandView | null>(`/api/campaigns/${id}/export`);
  const prints = fingerprints(team, page);
  const here = PAGES.find(([end]) => path === `/campaigns/${id}${end}`)?.[0];

  // Looking at a tab marks it as seen.
  useEffect(() => {
    if (!prints || here === undefined) return;
    try {
      window.localStorage.setItem(storeKey(id, here), prints[here]);
    } catch {
      // Private browsing: no dots, nothing breaks.
    }
  });

  return (
    <nav className="nav" aria-label="Slate">
      <ul className="wrap">
        {PAGES.map(([end, name]) => {
          const href = `/campaigns/${id}${end}`;
          const seen = prints && end !== here ? seenPrint(id, end) : null;
          const fresh = !!prints && seen !== null && seen !== prints[end];
          return (
            <li key={end}>
              <Link href={href} aria-current={path === href ? "page" : undefined}>
                {name}
                {fresh && <><i className="tab-dot" aria-hidden="true" /><span className="hidden"> (updated)</span></>}
              </Link>
            </li>
          );
        })}
        {/* The demo's second window: what the creators see. Creator team only, never above brand views. */}
        {here === "" && (
          <li className="phone-link">
            <a href="/phone" target="slate-phone" rel="noopener">
              Open the creator&rsquo;s phone<span className="hidden"> (opens in a new window)</span>
            </a>
          </li>
        )}
      </ul>
    </nav>
  );
}
