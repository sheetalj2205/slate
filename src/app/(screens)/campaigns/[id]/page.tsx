import { Suspense } from "react";
import { CampaignScreen } from "@/components/CampaignScreen";
import { Waiting } from "@/components/Waiting";

async function Campaign({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CampaignScreen key={id} id={id} />;
}

export default function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Waiting problem={null} what="the campaign" />}>
      <Campaign params={params} />
    </Suspense>
  );
}
