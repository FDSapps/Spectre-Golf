import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { Inter, Inter_Tight } from "next/font/google";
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
