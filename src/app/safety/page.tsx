import Link from "next/link";
export default function Page() {
  return (
    <main className="legal">
      <Link href="/">← UnknownBuddy</Link>
      <h1>Safety</h1>
      <p className="draft-note">Draft — review before public launch.</p>
      <h2>Age rules</h2>
      <p>
        Minimum age is 14. If you are 14–17, you can browse the Live Board and
        post on the public Kindness Wall, but private one-to-one chat, friend
        adding, skill listing and video calls are locked until 18. Never move
        a conversation with a buddy to another app.
      </p>
      <h2>Stay anonymous</h2>
      <p>
        Never share your phone number, email, social handles, school, workplace,
        or address. The personal-info filter masks common patterns, but clever
        spellings can slip through — protect yourself first.
      </p>
      <h2>Report and block</h2>
      <p>
        Use Report or Block in any chat. Blocking ends the chat and prevents
        future matching with that identity. Reports include a limited snapshot
        for moderation.
      </p>
      <h2>Video links</h2>
      <p>
        Video calls are for adults (18+) only and are always optional. The
        room opens immediately with no admission wait, and the other person
        can see and hear you. Only join when you trust the
        situation, and leave any time.
      </p>
      <h2>Money and scams</h2>
      <p>
        Never send money, gift cards, codes, or documents to a buddy, even
        one who helped you. Real helpers never ask.
      </p>
      <h2>If you feel unsafe</h2>
      <p>
        End the chat immediately. If someone threatens you or you believe a
        minor is involved, report it and contact local authorities if needed.
      </p>
    </main>
  );
}
