import type { Metadata } from "next";
import { DM_Mono, Inter, Playfair_Display } from "next/font/google";
import "./globals.css";

const sans = Inter({ subsets: ["latin"], variable: "--sans" });
const mono = DM_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--mono" });
// Stands in for Boska if Fontshare cannot be reached.
const backup = Playfair_Display({ subsets: ["latin"], weight: "700", style: "italic", variable: "--backup", preload: false });

export const metadata: Metadata = {
  title: "Slate",
  description: "Keeps the deal alive once creators start replying.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${backup.variable}`}>
      <body>
        {/* Boska Bold Italic. Linked, not copied, because its licence does not let a public repo share the files. */}
        <link rel="stylesheet" href="https://api.fontshare.com/v2/css?f[]=boska@701&display=swap" precedence="default" />
        {children}
      </body>
    </html>
  );
}
