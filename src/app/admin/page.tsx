"use client";
import { useState } from "react";
import Link from "next/link";

interface Report {
  id: string; reporterId: string; reportedId: string; reason: string;
  mode: string; topic: string; messages: unknown; at: number; status: string;
}

export default function AdminPage() {
  const [secret, setSecret] = useState("");
  const [reports, setReports] = useState<Report[]>([]);
  const [error, setError] = useState("");

  async function load() {
    setError("");
    const res = await fetch("/api/admin/reports", { headers: { "x-admin-secret": secret } });
    if (!res.ok) { setError("Unauthorized or API unavailable."); return; }
    const data = await res.json();
    setReports(data.reports || []);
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
        <button onClick={load}>Load reports</button>
      </div>
      {error && <p className="error">{error}</p>}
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
