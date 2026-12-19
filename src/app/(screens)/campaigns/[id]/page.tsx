import { Suspense } from "react";
import { CampaignScreen } from "@/components/CampaignScreen";

async function Campaign({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CampaignScreen key={id} id={id} />;
}

export default function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p>Loading the campaign...</p>}>
      <Campaign params={params} />
    </Suspense>
  );
}
