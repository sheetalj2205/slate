import type { Metadata } from "next";
import { PhoneWindow } from "@/components/PhoneWindow";
import "../phone.css";

export const metadata: Metadata = { title: "Creator phones, Slate", robots: { index: false, follow: false } };

/** The demo's second window: each invited creator's real offer page, in a phone. */
export default function PhonePage() {
  return <PhoneWindow />;
}
