import { Suspense } from "react";
import { SlateHeader, SlateHeaderBar } from "@/components/SlateHeader";
import { SlateNav } from "@/components/SlateNav";

export default function CampaignLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  return (
    <>
      <Suspense fallback={<SlateHeaderBar />}><SlateHeader params={params} /></Suspense>
      <Suspense fallback={<div className="nav" />}><SlateNav /></Suspense>
      <main>{children}</main>
    </>
  );
}
