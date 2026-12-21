"use client";
import { useState } from "react";
import Link from "next/link";

interface Feedback {
  id: string; category: string; message: string; replyEmail: string | null;
  name: string | null; buddyCode: string | null; context: string | null;
  emailed: boolean; at: number;
}
interface Report {
  id: string; reporterId: string; reportedId: string; reason: string;
  mode: string; topic: string; messages: unknown; at: number; status: string;
}

export default function AdminPage() {
  const [secret, setSecret] = useState("");
  const [reports, setReports] = useState<Report[]>([]);
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [error, setError] = useState("");

  async function load() {
    setError("");
    const res = await fetch("/api/admin/reports", { headers: { "x-admin-secret": secret } });
    if (!res.ok) { setError("Unauthorized or API unavailable."); return; }
    const data = await res.json();
    setReports(data.reports || []);
    const fb = await fetch("/api/admin/feedback", { headers: { "x-admin-secret": secret } });
    if (fb.ok) setFeedback((await fb.json()).feedback || []);
  }

  return (
    <main className="legal">
      <Link href="/">← UnknownBuddy</Link>
      <h1>Moderation</h1>
      <p className="draft-note">
        Protected by the ADMIN_SECRET environment variable (set it in Vercel).
        Never commit a real secret.
      </p>
      <div className="admin-row">
        <input
          type="password" value={secret} onChange={(e) => setSecret(e.target.value)}
          placeholder="Admin secret"
        />
        <button onClick={load}>Load reports &amp; feedback</button>
      </div>
      {error && <p className="error">{error}</p>}
      <h2>Feedback / help requests</h2>
      {feedback.length === 0 && !error && <p>No feedback loaded.</p>}
      {feedback.map((f) => (
        <article key={f.id} className="report-card">
          <strong>{f.category}</strong> · {new Date(f.at).toLocaleString()} ·{" "}
          {f.emailed ? "emailed to owner" : "stored (email pending/failed)"}
          <div>
            From: {f.name || "anonymous"}
            {f.buddyCode ? <> · Buddy code: <code>{f.buddyCode}</code></> : null}
            {f.replyEmail ? <> · Reply to: {f.replyEmail}</> : null}
          </div>
          <p>{f.message}</p>
          {f.context && <div>Context: {f.context}</div>}
        </article>
      ))}
      <h2>Reports</h2>
      {reports.length === 0 && !error && <p>No reports loaded.</p>}
      {reports.map((r) => (
        <article key={r.id} className="report-card">
          <strong>{r.reason}</strong> · {r.status} · {new Date(r.at).toLocaleString()}
          <div>
            Mode: {r.mode} · Topic: {r.topic} · Reported: <code>{r.reportedId}</code>
          </div>
          <pre>{JSON.stringify(r.messages, null, 2)}</pre>
        </article>
      ))}
    </main>
  );
}
