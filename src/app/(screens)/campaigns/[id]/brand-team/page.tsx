import type { Metadata } from "next";
import { Suspense } from "react";
import { BrandTeamScreen } from "@/components/BrandTeamScreen";
import { Waiting } from "@/components/Waiting";

export const metadata: Metadata = { title: "Brand team view, Slate" };

async function View({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BrandTeamScreen key={id} id={id} />;
}

export default function BrandTeamPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Waiting problem={null} what="the brand team view" />}>
      <View params={params} />
    </Suspense>
  );
}
