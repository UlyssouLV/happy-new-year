import type { Metadata } from "next";

export const metadata: Metadata = { title: "Administration des lettres" };

export default function Administration({ children }: { children: React.ReactNode }) {
  return <main className="admin">{children}</main>;
}
