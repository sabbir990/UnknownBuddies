import Link from "next/link";
export default function Page() {
  return (
    <main className="legal">
      <Link href="/">← UnknownBuddy</Link>
      <h1>Terms of Use</h1>
      <p className="draft-note">Draft — requires legal review before public launch.</p>
      <h2>18+ only</h2>
      <p>UnknownBuddy is for adults. By using it you confirm you are at least 18 years old.</p>
      <h2>Be kind, stay anonymous</h2>
      <p>
        No harassment, hate, sexual content, spam, scams, threats, or sharing
        personal details (phone, email, social handles, addresses). The app
        filters personal information, but you are responsible for what you share.
      </p>
      <h2>Help, not professional advice</h2>
      <p>
        Buddies are strangers, not professionals. Study help, mock interviews
        and local tips are peer support, not certified advice. Verify important
        information yourself.
      </p>
      <h2>Google Meet</h2>
      <p>
        Sending or joining a Google Meet link is optional and happens on
        Google&apos;s service under Google&apos;s terms. Meet may reveal your
        Google name and photo.
      </p>
      <h2>Moderation</h2>
      <p>
        We may remove content, restrict identities, or suspend access for rule
        violations. Reports may include a limited chat snapshot for review.
      </p>
      <h2>No warranty</h2>
      <p>The service is provided as-is, without guarantees of availability or matching.</p>
    </main>
  );
}
