import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { Inter, Inter_Tight } from "next/font/google";
// Self-hosted from npm: next/font/google fails on Vercel for these two.
import "@fontsource-variable/archivo";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const interTight = Inter_Tight({ variable: "--font-inter-tight", subsets: ["latin"], weight: ["600", "700"] });

export const metadata: Metadata = {
  title: "Spectre",
  description: "Golf course intelligence",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <ClerkProvider signInUrl="/sign-in">
      <html lang="en">
        <body className={`${inter.variable} ${interTight.variable} antialiased`}>{children}</body>
      </html>
    </ClerkProvider>
  );
}
