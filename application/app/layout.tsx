import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Happy New Year", robots: { index: false, follow: false } };

export default function Racine({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
