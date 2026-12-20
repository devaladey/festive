import Link from "next/link";
export default function NotFound() {
  return (
    <main className="wrap hero">
      <h1>We couldn't find that greeting</h1>
      <p className="muted">The link may be mistyped. Ask the sender to share it again, or make your own.</p>
      <Link className="btn primary" href="/create">Create a Greeting</Link>
    </main>
  );
}
