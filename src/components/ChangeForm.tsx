"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { OfferView } from "@/contracts";
import { formatCents } from "@/lib/money";
import { changeMessage, feeNumber, numbersToCheck, type Changes } from "./creatorMessages";
import { shortDate } from "./format";

type Recognition = {
  lang: string;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type SpeechWindow = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

const speech = () => {
  const w = window as unknown as SpeechWindow;
  // Browsers only allow the microphone on https or localhost.
  return window.isSecureContext ? (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) : null;
};
const never = () => () => {};
const EMPTY: Changes = { feeDollars: "", postDate: "", reuseDays: "", noAds: false, note: "" };
const MAX = 4000;

type Props = {
  offer: OfferView;
  /** Price, date and rights can only change before the creator has said yes. */
  termsToo: boolean;
  busy: boolean;
  onSend: (text: string, channel: "text" | "voice") => void;
  /** What went wrong, or the message while Slate reads it. Shown above the send button. */
  alert?: React.ReactNode;
};

export function ChangeForm({ offer, termsToo, busy, onSend, alert }: Props) {
  const { terms } = offer;
  const [form, setForm] = useState<Changes>(EMPTY);
  const [spoken, setSpoken] = useState(false);
  const [checked, setChecked] = useState(false);
  const [listening, setListening] = useState(false);
  const [micProblem, setMicProblem] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const mic = useRef<Recognition | null>(null);
  const canSpeak = useSyncExternalStore(never, () => speech() !== null, () => false);

  useEffect(() => () => mic.current?.abort(), []);

  const set = (change: Partial<Changes>) => {
    setForm((f) => ({ ...f, ...change }));
    setErrors({});
  };
  const setNote = (note: string) => {
    set({ note });
    setChecked(false);
    if (!note.trim()) setSpoken(false);
  };

  function speak() {
    if (listening) return mic.current?.stop();
    const Recognizer = speech();
    if (!Recognizer) return;
    const r = new Recognizer();
    r.lang = "en-US";
    r.continuous = true;
    r.onresult = (e) => {
      let heard = "";
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) heard += e.results[i][0].transcript;
      if (!heard.trim()) return;
      setForm((f) => ({ ...f, note: `${f.note.trim()} ${heard.trim()}`.trim() }));
      setSpoken(true);
      setChecked(false);
      setErrors({});
    };
    r.onerror = (e) => {
      if (e.error === "aborted") return;
      setMicProblem(
        e.error === "no-speech" ? "Nothing was heard. Try again, or type your message."
          : e.error === "not-allowed" || e.error === "service-not-allowed" ? "The microphone is blocked for this page. Allow it in your browser, or type your message."
            : "Voice isn't working right now. Type your message instead.",
      );
    };
    r.onend = () => setListening(false);
    mic.current = r;
    setMicProblem(null);
    try {
      r.start();
      setListening(true);
    } catch {
      setMicProblem("Voice isn't working right now. Type your message instead.");
    }
  }

  const toCheck = spoken ? numbersToCheck(form.note) : [];
  const fee = feeNumber(form.feeDollars);
  const feeOk = !form.feeDollars.trim() || (Number.isFinite(fee) && fee > 0);
  const preview = feeOk ? changeMessage(form) : "";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (listening) return;
    const found: Record<string, string> = {};
    if (!feeOk) found.fee = "Enter an amount in dollars, such as 4800.";
    if (form.reuseDays.trim() && !(Number.isInteger(Number(form.reuseDays)) && Number(form.reuseDays) > 0 && Number(form.reuseDays) <= 999)) found.days = "Enter a number of days, such as 14.";
    if (toCheck.length && !checked) found.check = "Check the numbers first.";
    if (!Object.keys(found).length && !preview) found.note = termsToo ? "Change something above or write a message." : "Write a message first.";
    if (preview.length > MAX) found.note = `Shorten your message. It can be ${MAX.toLocaleString("en-US")} characters at most.`;
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) document.getElementById(`f-${first}`)?.focus();
    else onSend(preview, spoken ? "voice" : "text");
  }

  const described = (name: string) => ({ id: `f-${name}`, "aria-invalid": !!errors[name], "aria-describedby": errors[name] ? `e-${name}` : undefined });
  const error = (name: string) => errors[name] && <p className="alert" id={`e-${name}`}>{errors[name]}</p>;
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  return (
    <form className="ask" onSubmit={submit} noValidate>
      {termsToo && (
        <fieldset>
          <legend>Fill in only what you want to change</legend>
          <div>
            <label htmlFor="f-fee">Total fee in dollars</label>
            <p className="soft" id="h-fee">Now {formatCents(offer.feeCents)}</p>
            <input {...described("fee")} inputMode="decimal" autoComplete="off" value={form.feeDollars} onChange={(e) => set({ feeDollars: e.target.value })} />
            {error("fee")}
          </div>
          <div>
            <label htmlFor="f-date">Post date</label>
            <p className="soft">Now {terms.postDate ? shortDate(terms.postDate) : "not agreed"}</p>
            <input id="f-date" type="date" min={today} value={form.postDate} onChange={(e) => set({ postDate: e.target.value })} />
          </div>
          {!!terms.reuse?.channels.length && (
            <div>
              <label htmlFor="f-days">Days the brand can reuse your video</label>
              <p className="soft">Now {terms.reuse.days ?? "not agreed"}</p>
              <input {...described("days")} inputMode="numeric" autoComplete="off" value={form.reuseDays} onChange={(e) => set({ reuseDays: e.target.value })} />
              {error("days")}
            </div>
          )}
          {terms.adsAllowed !== false && (
            <label className="tick"><input type="checkbox" checked={form.noAds} onChange={(e) => set({ noAds: e.target.checked })} /> No paid ads</label>
          )}
        </fieldset>
      )}

      <div>
        <label htmlFor="f-note">{termsToo ? "Message or question" : "Your message"}</label>
        <textarea {...described("note")} rows={4} value={form.note} onChange={(e) => setNote(e.target.value)} />
        {error("note")}
        {canSpeak && (
          <button type="button" className="link speak" aria-pressed={listening} disabled={busy} onClick={speak}>{listening ? "Stop listening" : "Speak instead"}</button>
        )}
        <p role="status" className="soft">{listening ? "Listening. Your words appear above. Press stop when you're done." : spoken ? "Read it through. Fix anything that came out wrong." : ""}</p>
        {micProblem && <p className="alert" role="alert">{micProblem}</p>}
      </div>

      {toCheck.length > 0 && (
        <div className="check">
          <label className="tick">
            <input type="checkbox" {...described("check")} checked={checked} onChange={(e) => { setChecked(e.target.checked); setErrors({}); }} />
            <span>I said <b>{toCheck.join(" and ")}</b>, and that&apos;s right</span>
          </label>
          {error("check")}
        </div>
      )}

      {termsToo && preview && preview !== form.note.trim() && (
        <div>
          <p className="soft">The manager will get:</p>
          <p className="quote">{preview}</p>
        </div>
      )}

      <div className="dock">
        {alert}
        <button className="go" disabled={busy || listening}>{busy ? "Sending..." : "Send message"}</button>
        <p className="fine">Sending this does not accept the offer{termsToo ? "" : " or cancel it"}.</p>
      </div>
    </form>
  );
}
