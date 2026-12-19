"use client";

import { useEffect, useRef, useState } from "react";
import type { PhoneCreator, PhoneView } from "@/contracts";
import { api, messageOf } from "./api";

/** Faster than the manager's screens, so an invite lands on the phone within a few seconds. */
const PHONE_REFRESH_MS = 3000;

type Pick = { campaignId: string; creatorId: string; path: string };
const same = (a: Pick | null, deal: string, c: PhoneCreator) => a?.campaignId === deal && a.creatorId === c.creatorId;

/**
 * For the demo: a second window next to Slate. Creators are grouped by deal;
 * the phone shows the selected creator's real /o/ page. New invites and
 * replies appear without a reload. The open page never jumps to a newer
 * offer on its own, so a half-typed reply is never lost.
 */
export function PhoneWindow() {
  const [view, setView] = useState<PhoneView>();
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState<Pick | null>(null);
  const [asking, setAsking] = useState(false);
  const [resetting, setResetting] = useState(false);
  const keep = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let live = true;
    const load = () =>
      api<PhoneView>("/api/phone").then(
        (v) => { if (live) { setView(v); setProblem(null); } },
        (e) => { if (live) setProblem(messageOf(e)); },
      );
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, PHONE_REFRESH_MS);
    return () => { live = false; clearInterval(timer); };
  }, []);

  useEffect(() => { if (asking) keep.current?.focus(); }, [asking]);

  const all = (view?.deals ?? []).flatMap((d) => d.creators.map((c) => ({ deal: d.campaignId, c })));
  const shown = all.find((x) => same(open, x.deal, x.c)) ?? all[0];
  const path = shown && same(open, shown.deal, shown.c) ? open!.path : shown?.c.path;
  const pick = (deal: string, c: PhoneCreator) => setOpen({ campaignId: deal, creatorId: c.creatorId, path: c.path });

  async function reset() {
    setResetting(true);
    try {
      await api("/api/session/reset", "POST", { start: "crm" });
      setOpen(null);
      setView({ deals: [] });
      setAsking(false);
    } catch (e) {
      setProblem(messageOf(e));
    } finally {
      setResetting(false);
    }
  }

  return (
    <main className="phone-window">
      <section className="phone-list" aria-label="Creators">
        <h1>Creator phones</h1>
        <p className="soft">Each creator sees only their own offer. New invites show up here by themselves.</p>
        {problem && <p className="phone-problem" role="alert">{problem}</p>}
        {!view && !problem && <p className="soft">Loading…</p>}
        {view && all.length === 0 && (
          <p className="phone-empty">No invites yet. Send one from Slate and the creator&rsquo;s phone shows up here.</p>
        )}
        {view?.deals.filter((d) => d.creators.length).map((d) => (
          <div key={d.campaignId} className="phone-deal">
            <h2>{d.brand}</h2>
            <ul>
              {d.creators.map((c) => {
                const on = shown?.deal === d.campaignId && shown.c.creatorId === c.creatorId;
                return (
                  <li key={c.creatorId}>
                    <button aria-pressed={on} onClick={() => pick(d.campaignId, c)}>
                      <b>{c.name}</b>
                      <span>{c.statusLabel}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {shown && path !== shown.c.path && (
          <div className="phone-newer" role="status">
            <p>{shown.c.name} was sent a new offer. The phone still shows the old link.</p>
            <button onClick={() => pick(shown.deal, shown.c)}>Open the new offer</button>
          </div>
        )}
        <div className="phone-reset">
          {!asking ? (
            <button className="quiet" onClick={() => setAsking(true)}>Reset demo</button>
          ) : (
            <div role="alertdialog" aria-labelledby="reset-q" aria-describedby="reset-d" className="phone-confirm">
              <p id="reset-q"><b>Start the demo again?</b></p>
              <p id="reset-d" className="soft">Every deal, invite and reply in this demo is cleared. Slate opens at the CRM.</p>
              <div className="phone-confirm-actions">
                <button onClick={reset} disabled={resetting}>{resetting ? "Resetting…" : "Reset"}</button>
                <button ref={keep} className="quiet" onClick={() => setAsking(false)} disabled={resetting}>Keep it</button>
              </div>
            </div>
          )}
        </div>
      </section>
      <section className="phone-stage" aria-label="Phone">
        {shown && path ? (
          <div className="phone-frame">
            <iframe key={path} src={path} title={`${shown.c.name}'s phone`} allow="microphone" />
          </div>
        ) : (
          <div className="phone-frame phone-off" aria-hidden="true" />
        )}
      </section>
    </main>
  );
}
