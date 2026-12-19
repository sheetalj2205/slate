import { Suspense } from "react";
import { ViewSwitcher } from "@/components/ViewSwitcher";

export default function CampaignLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={<div className="views" />}>
        <ViewSwitcher />
      </Suspense>
      {children}
    </>
  );
}
