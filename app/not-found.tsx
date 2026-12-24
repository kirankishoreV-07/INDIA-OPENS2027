import Link from "next/link";

export default function NotFound() {
  return (
    <main className="narrow">
      <h1>That page is off the menu.</h1>
      <p><Link href="/">Back to ordering</Link></p>
    </main>
  );
}
