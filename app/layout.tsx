import type { Metadata } from "next";
import { Bricolage_Grotesque, Figtree } from "next/font/google";
import { Nav } from "./components/Nav";
import "./globals.css";

const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-display" });
const body = Figtree({ subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = { title: "Twiggy Genie", description: "Order food from any AI assistant, safely, over MCP." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>
        <a className="skip" href="#content">Skip to content</a>
        <div className="ambient" aria-hidden><i /><i /></div>
        <Nav />
        <div id="content">{children}</div>
      </body>
    </html>
  );
}
