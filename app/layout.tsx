import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = { title: "Twiggy Genie", description: "Order food from any AI assistant, safely, over MCP." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <nav>
          <Link className="logo" href="/">Twiggy Genie</Link>
          <Link href="/orders">Orders</Link>
          <Link href="/profile">Profile</Link>
          <Link href="/connect">Connect your AI</Link>
          <Link href="/lab">Attack lab</Link>
        </nav>
        {children}
      </body>
    </html>
  );
}
