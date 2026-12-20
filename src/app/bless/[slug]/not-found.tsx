import Link from "next/link";
export default function Unavailable() {
  return (
    <main className="wrap hero">
      <h1>This festive page is unavailable</h1>
      <p className="muted">This link may be invalid, expired, or removed by its creator. You can still create your own free page below!</p>
      <Link className="btn primary" href="/create/blessing">Create My Own Page</Link>
    </main>
  );
}
