import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { SITE_NAME } from "@/lib/site-branding";
import "./globals.css";

export const metadata: Metadata = {
  title: SITE_NAME,
  description: "Examine commonly held misconceptions.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
