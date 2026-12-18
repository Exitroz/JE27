import type { Metadata, Viewport } from "next";
import { EB_Garamond } from "next/font/google";
import { couple, wedding } from "@/content/site";
import "./globals.css";

// One family carries the page, as on engraved stationery. Downloaded at build
// time and served from this site, so guests make no request to a font host.
const garamond = EB_Garamond({
  subsets: ["latin"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-garamond",
  fallback: ["Georgia", "Times New Roman", "serif"],
});

export const metadata: Metadata = {
  title: `${couple.display}, ${wedding.displayDate} (${couple.brand})`,
  description: `The wedding invitation of ${couple.spoken}, ${wedding.displayDate}, ${wedding.city}.`,
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#424b2e",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-CA" className={garamond.variable} suppressHydrationWarning>
      <body>
        {/* Without scripting there is no envelope to open: show the invitation itself. */}
        <noscript>
          <style>{`.entrance{display:none}`}</style>
        </noscript>
        {children}
      </body>
    </html>
  );
}
