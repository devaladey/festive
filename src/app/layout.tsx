import type { Metadata } from "next";
import { Alata, Playfair_Display, Red_Hat_Mono } from "next/font/google";
import "./globals.css";

const playfair = Playfair_Display({ subsets: ["latin"], variable: "--font-playfair", weight: ["600", "700"] });
const alata = Alata({ subsets: ["latin"], variable: "--font-alata", weight: "400" });
const redhat = Red_Hat_Mono({ subsets: ["latin"], variable: "--font-redhat", weight: ["500"] });

export const metadata: Metadata = {
  title: "Do Christmas for Me: Festive Nigerian greetings & surprises",
  description: "Create a beautiful festive greeting, free, no login, ready for WhatsApp.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${playfair.variable} ${alata.variable} ${redhat.variable}`}>
      <body>{children}</body>
    </html>
  );
}
