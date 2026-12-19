"use client";

import Link from "next/link";
import { useState } from "react";
import type { CampaignView } from "@/contracts";
import { currentOffer } from "./replyPlan";
import { usePolled } from "./usePolled";
import { Waiting } from "./Waiting";
import { phonePath } from "./whatIfPlan";

/** For the demo: each invited creator's real private page, in a phone-sized window. */
export function PhoneScreen({ id }: { id: string }) {
  const { data: campaign, problem } = usePolled<CampaignView>(`/api/campaigns/${id}`);
  const [open, setOpen] = useState<{ creatorId: string; path: string } | null>(null);
  if (!campaign) return <Waiting problem={problem} what="the creators' phones" />;

  const phones = campaign.creators.flatMap((c) => {
    const offer = currentOffer(campaign, c.id);
    const path = phonePath(campaign, offer?.id);
    return offer && path ? [{ creatorId: c.id, name: c.name, status: offer.statusLabel, path }] : [];
  });
  if (phones.length === 0) {
    return (
      <div className="slate">
        <div className="wrap">
          <h1>No invites sent yet</h1>
          <p className="lead">Send them from the <Link href={`/campaigns/${id}`}>creator team view</Link>. Each creator&rsquo;s phone then shows up here.</p>
        </div>
      </div>
    );
  }
  const shown = phones.find((p) => p.creatorId === open?.creatorId) ?? phones[0];
  const path = open?.creatorId === shown.creatorId ? open.path : shown.path;
  const pick = (p: (typeof phones)[number]) => setOpen({ creatorId: p.creatorId, path: p.path });
  return (
    <div className="wrap below phones">
      <div>
        <h1>Whose phone?</h1>
        <p className="soft">Each creator sees only their own offer.</p>
        <ul>
          {phones.map((p) => (
            <li key={p.creatorId}>
              <button aria-pressed={p.creatorId === shown.creatorId} onClick={() => pick(p)}><b>{p.name}</b> <span>{p.status}</span></button>
            </li>
          ))}
        </ul>
        {/* The open page stays put, so a half-typed reply is never lost to a newer offer. */}
        {path !== shown.path && (
          <div className="newer" role="status">
            <p>{shown.name} was sent a new offer. The phone still shows the old link.</p>
            <button className="go" onClick={() => pick(shown)}>Open the new offer</button>
          </div>
        )}
      </div>
      <iframe key={path} src={path} title={`${shown.name}'s phone`} allow="microphone" />
    </div>
  );
}
