import Link from "next/link";

export default function ScreensLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="top">
        <div>
          <Link href="/">Slate</Link>
          <Link href="/">All deals</Link>
        </div>
      </header>
      <main>{children}</main>
    </>
  );
}
