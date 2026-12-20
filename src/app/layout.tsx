import "./styles.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "deski — From project brief to proposal",
  description: "Share your project brief and receive a structured proposal with rule-based pricing, clear timelines, approval from Telegram or the admin portal, and live tracking by link or email.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
