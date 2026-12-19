import type { Metadata } from "next";
import { Suspense } from "react";
import { PhoneScreen } from "@/components/PhoneScreen";
import { Waiting } from "@/components/Waiting";

export const metadata: Metadata = { title: "Creator phone, Slate" };

async function View({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PhoneScreen key={id} id={id} />;
}

export default function PhonePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Waiting problem={null} what="the creators' phones" />}>
      <View params={params} />
    </Suspense>
  );
}
