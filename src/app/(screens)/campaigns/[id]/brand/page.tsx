import type { Metadata } from "next";
import { Suspense } from "react";
import { BrandScreen } from "@/components/BrandScreen";

export const metadata: Metadata = { title: "Brand page, Slate" };

async function View({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BrandScreen key={id} id={id} />;
}

export default function BrandPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p>Loading...</p>}>
      <View params={params} />
    </Suspense>
  );
}
