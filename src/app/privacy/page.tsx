import Link from "next/link";
export default function Page() {
  return (
    <main className="legal">
      <Link href="/">← UnknownBuddy</Link>
      <h1>Privacy Policy</h1>
      <p className="draft-note">Draft — requires legal review before public launch.</p>
      <h2>Anonymous by design</h2>
      <p>
        UnknownBuddy does not ask for your name, phone number, email, or social
        accounts. Your browser stores a random anonymous identity token so
        friends and blocks can work. Clearing browser storage creates a new
        identity and loses your friends list.
      </p>
      <h2>Temporary chats</h2>
      <p>
        Chat messages are relayed live through short-lived server state and are
        not stored as chat history in our database. They expire automatically.
      </p>
      <h2>Reported chats exception</h2>
      <p>
        If someone reports a chat, a limited snapshot (at most the last 50
        messages) is retained for safety review. Access is restricted to moderation.
      </p>
      <h2>Saved data</h2>
      <p>
        We store anonymous identity records (hashed tokens), friendships,
        private nicknames, blocks, reports, and Kindness Wall posts/replies.
        Country is detected approximately from hosting-provider geo headers to
        power the optional Bangladesh-only matching; we do not store raw IP
        addresses in the app database.
      </p>
      <h2>Service providers</h2>
      <p>
        The app is hosted on Vercel. Realtime notifications may use Pusher,
        ephemeral state may use Upstash Redis, and durable data may use a
        Postgres provider (such as Neon or Supabase). Video links you
        choose to send open an instant Jitsi video room with an unguessable
        room name; joining lets the other person see and hear you — only
        join if you are comfortable with that.
      </p>
      <h2>Ads</h2>
      <p>
        No ads are shown in this build. No ad network or cross-site
        tracking is enabled. If ads are enabled later, this policy will
        be updated first.
      </p>
      <h2>Feedback and help requests</h2>
      <p>
        If you send feedback or ask for help through the Feedback / Need
        help? option, your name, email address and message go to the owner
        of UnknownBuddy so they know who wrote and can reply and guide you.
        Name and email are required for that reason. It is used only for support, never for ads or tracking.
        You can also email{" "}
        <a href="mailto:unknownbuddies.parent@gmail.com">
          unknownbuddies.parent@gmail.com
        </a>{" "}
        directly.
      </p>
      <h2>Your choices</h2>
      <p>
        You can block, report, remove friends, and clear your local identity at
        any time. Contact details for privacy requests will be published here
        once the domain email is live.
      </p>
    </main>
  );
}
