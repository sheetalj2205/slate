import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Slate",
  description: "Keeps the deal alive once creators start replying.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
