import Link from "next/link";

export default function ScreensLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="top">
        <div className="wrap">
          <Link href="/" className="brand">Slate</Link>
          <Link href="/" className="label">All deals</Link>
        </div>
      </header>
      <main>{children}</main>
    </>
  );
}
