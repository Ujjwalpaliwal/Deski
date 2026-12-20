"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="state-shell">
      <div className="state-card">
        <span className="state-code">!</span>
        <p className="eyebrow">Application error</p>
        <h1>Something went wrong.</h1>
        <p>Try again, or return to the Deski home page. Your saved inquiries are safe.</p>
        <div className="state-actions">
          <button className="button" onClick={reset}>Try again</button>
          <Link className="button ghost" href="/">Home</Link>
        </div>
      </div>
    </main>
  );
}
