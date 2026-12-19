import type { Metadata } from "next";
import { Suspense } from "react";
import { BrandScreen } from "@/components/BrandScreen";
import { Waiting } from "@/components/Waiting";

export const metadata: Metadata = { title: "Brand’s page, Slate" };

async function View({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BrandScreen key={id} id={id} />;
}

export default function BrandPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Waiting problem={null} what="the brand's page" />}>
      <View params={params} />
    </Suspense>
  );
}
