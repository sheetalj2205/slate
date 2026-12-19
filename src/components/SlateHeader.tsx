import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { getDb } from "@/db/client";
import { optionalSessionId } from "@/server/http";
import { getCampaignRow } from "@/server/state";
import { BackArrow } from "./Icons";

const back = (dealId: string | null) => (
  <Link className="back" href={dealId ? `/deals/${encodeURIComponent(dealId)}` : "/"}>
    <BackArrow /> {dealId ? "Back to deal in OVO Talent CRM" : "Back to OVO Talent CRM"}
  </Link>
);

/**
 * Says which deal is open. Runs on the server and passes on three plain fields, because this header
 * also sits above the brand views, which must never receive a creator's fee.
 */
async function load(id: string) {
  try {
    const session = await optionalSessionId();
    if (!session) return null;
    const c = await getCampaignRow(getDb(), session, id);
    return { name: c.name, brand: c.brief.brand.value, dealId: c.crmDealId };
  } catch (e) {
    unstable_rethrow(e);
    // The page below explains what went wrong.
    return null;
  }
}

export function SlateHeaderBar({ name, brand, dealId = null }: { name?: string; brand?: string | null; dealId?: string | null }) {
  return (
    <header className="top">
      <div className="wrap">
        <span className="brand">Slate</span>
        {name && <p className="which"><b>{name}</b>{brand && <span className="soft">{brand}</span>}</p>}
        {back(dealId)}
      </div>
    </header>
  );
}

export async function SlateHeader({ params }: { params: Promise<{ id: string }> }) {
  const deal = await load((await params).id);
  return <SlateHeaderBar name={deal?.name} brand={deal?.brand} dealId={deal?.dealId} />;
}
