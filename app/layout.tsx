import type { Metadata } from "next";
import { BUSINESS_DETAILS } from "@/lib/legal";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "katex/dist/katex.min.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: BUSINESS_DETAILS.brand,
  authors: [{ name: BUSINESS_DETAILS.legalOperator }],
  creator: BUSINESS_DETAILS.legalOperator,
  publisher: BUSINESS_DETAILS.legalOperator,
  description: "Three-model consensus assistant with transparent agreement and disagreement",
  manifest: "/manifest.webmanifest",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
