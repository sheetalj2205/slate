import type { Metadata } from "next";
import { Suspense } from "react";
import { CreatorScreen } from "@/components/CreatorScreen";
import { Waiting } from "@/components/Waiting";
import "./creator.css";

// The link is private: keep it out of search results and out of the Referer header.
export const metadata: Metadata = { title: "Your offer", robots: { index: false, follow: false }, referrer: "no-referrer" };

async function Offer({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <CreatorScreen key={token} token={token} />;
}

/** Outside the (screens) group on purpose: a creator never sees the manager's header or links. */
export default function CreatorPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<main className="creator"><Waiting problem={null} what="your offer" /></main>}>
      <Offer params={params} />
    </Suspense>
  );
}
