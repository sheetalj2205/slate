import type { Metadata } from "next";
import { CrmHeader } from "@/components/CrmHeader";
import { CrmScreen } from "@/components/CrmScreen";

export const metadata: Metadata = { title: "OVO Talent CRM" };

export default function Home() {
  return (
    <>
      <CrmHeader />
      <main><CrmScreen /></main>
    </>
  );
}
