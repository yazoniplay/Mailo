import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mailo — Your inbox is full. Your attention isn’t.",
  description: "A calmer workspace for email. See what matters, keep track of replies, and spend less time sorting through noise."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
