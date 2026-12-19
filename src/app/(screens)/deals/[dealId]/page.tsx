import type { Metadata } from "next";
import { Suspense } from "react";
import { CrmHeader } from "@/components/CrmHeader";
import { DealScreen } from "@/components/DealScreen";
import { Waiting } from "@/components/Waiting";

export const metadata: Metadata = { title: "Deal, OVO Talent CRM" };

async function Deal({ params }: { params: Promise<{ dealId: string }> }) {
  const dealId = decodeURIComponent((await params).dealId);
  return <DealScreen key={dealId} dealId={dealId} />;
}

export default function DealPage({ params }: { params: Promise<{ dealId: string }> }) {
  return (
    <>
      <CrmHeader />
      <main><Suspense fallback={<Waiting problem={null} what="the deal" />}><Deal params={params} /></Suspense></main>
    </>
  );
}
