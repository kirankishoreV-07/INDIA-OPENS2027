"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Orb } from "./Art";

const LINKS = [["/", "Order"], ["/orders", "My orders"], ["/profile", "Profile"], ["/connect", "Connect your AI"], ["/lab", "Attack lab"]];

export function Nav() {
  const path = usePathname();
  return (
    <nav className="nav">
      <Link className="brand" href="/"><span className="lamp"><Orb size={32} /></span>Twiggy Genie</Link>
      {LINKS.map(([href, name]) => (
        <Link key={href} className="link" href={href} aria-current={path === href ? "page" : undefined}>{name}</Link>
      ))}
    </nav>
  );
}
