import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mailo — Your inbox, intelligently managed",
  description: "A calmer, more intelligent way to manage email."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
