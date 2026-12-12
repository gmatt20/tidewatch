import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TideWatch",
  description: "See how the Dec 22–26 king tide compares with your street in Newport Beach.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
