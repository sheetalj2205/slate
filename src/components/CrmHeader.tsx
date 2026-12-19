import Link from "next/link";

export function CrmHeader() {
  return (
    <header className="top">
      <div className="wrap"><Link href="/" className="crm-name">OVO Talent CRM</Link></div>
    </header>
  );
}
