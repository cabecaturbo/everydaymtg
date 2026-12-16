import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Everyday MTG", template: "%s · Everyday MTG" },
  description: "A private table for playing Commander, Modern and Standard with your friends in the browser.",
};

export const viewport: Viewport = {
  themeColor: "#2A1E18",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
