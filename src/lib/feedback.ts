/**
 * User feedback / help requests.
 *
 * Every submission is stored in Neon first (nothing is lost), then emailed
 * to the owner through FormSubmit's free AJAX relay — no SMTP credentials
 * and no billing. The recipient is env-configurable via FEEDBACK_EMAIL and
 * defaults to the owner's mother account. FormSubmit requires a one-time
 * activation: the first submission sends an "Activate Form" email to the
 * recipient, who clicks it once; after that every submission lands in the
 * inbox. Until activation, submissions are still stored and readable in
 * /admin, so the user-facing success wording never claims more than
 * "received".
 */

export const FEEDBACK_CATEGORIES = ["bug", "stuck", "question", "suggestion"] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  bug: "Bug — something is broken",
  stuck: "I'm stuck — I can't do something",
  question: "Question — I need clarification",
  suggestion: "Suggestion / feedback",
};

export const MAX_FEEDBACK_MESSAGE = 2000;
export const DEFAULT_FEEDBACK_EMAIL = "unknownbuddies.parent@gmail.com";

export interface FeedbackInput {
  category: FeedbackCategory;
  message: string;
  replyEmail: string;
  name: string;
  context: string | null;
}

export type FeedbackValidation =
  | { ok: true; value: FeedbackInput }
  | { ok: false; error: string }
  | { ok: false; honeypot: true };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function clean(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** Validate a raw feedback body. A filled honeypot field means a bot:
 *  the caller should pretend success and store/email nothing. */
export function validateFeedback(body: Record<string, unknown>): FeedbackValidation {
  if (clean(body.website, 200)) return { ok: false, honeypot: true };
  const category = FEEDBACK_CATEGORIES.includes(body.category as FeedbackCategory)
    ? (body.category as FeedbackCategory)
    : null;
  if (!category) return { ok: false, error: "Pick what this is about first." };
  const message = clean(body.message, MAX_FEEDBACK_MESSAGE);
  if (message.length < 3) {
    return { ok: false, error: "Write a little more so we can help you." };
  }
  const name = clean(body.name, 80);
  if (name.length < 2) {
    return { ok: false, error: "Please write your name so we know who to help." };
  }
  const replyEmail = clean(body.replyEmail, 254);
  if (!replyEmail) {
    return { ok: false, error: "Please write your email so we can reply and guide you." };
  }
  if (!EMAIL_RE.test(replyEmail)) {
    return { ok: false, error: "That email doesn't look right — please check it." };
  }
  return {
    ok: true,
    value: {
      category,
      message,
      replyEmail,
      name,
      context: clean(body.context, 300) || null,
    },
  };
}

export function feedbackRecipient(): string {
  const fromEnv = (process.env.FEEDBACK_EMAIL || "").trim();
  return EMAIL_RE.test(fromEnv) ? fromEnv : DEFAULT_FEEDBACK_EMAIL;
}

export interface FeedbackEmailData extends FeedbackInput {
  id: string;
  buddyCode: string | null;
  at: number;
}

/** FormSubmit AJAX payload. `_replyto` lets the owner just hit Reply. */
export function buildRelayPayload(data: FeedbackEmailData): Record<string, string> {
  const payload: Record<string, string> = {
    _subject: `[UnknownBuddy] ${FEEDBACK_CATEGORY_LABELS[data.category]}`,
    _template: "table",
    _url: "https://unknownbuddies.web.app/",
    Category: FEEDBACK_CATEGORY_LABELS[data.category],
    Message: data.message,
    "Reply email": data.replyEmail,
    Name: data.name,
    "Buddy code": data.buddyCode || "(no identity yet)",
    Context: data.context || "(not sent)",
    "Submitted at": new Date(data.at).toISOString(),
    "Feedback ID": data.id,
  };
  payload._replyto = data.replyEmail;
  return payload;
}

export interface RelayResult { ok: boolean; detail: string }

/**
 * Email one feedback submission via the relay. Never throws: a relay
 * failure is logged by the caller and the stored copy in Neon / /admin
 * remains the source of truth.
 */
export async function sendFeedbackEmail(
  data: FeedbackEmailData,
  fetchFn: typeof fetch = fetch,
): Promise<RelayResult> {
  const to = feedbackRecipient();
  try {
    const res = await fetchFn(`https://formsubmit.co/ajax/${encodeURIComponent(to)}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json", Accept: "application/json",
        // FormSubmit rejects server-side posts with no Referer ("open this
        // page through a web server"); identify the real site origin.
        Referer: "https://unknownbuddies.web.app/",
        Origin: "https://unknownbuddies.web.app",
      },
      body: JSON.stringify(buildRelayPayload(data)),
      signal: AbortSignal.timeout(8000),
    });
    const text = (await res.text().catch(() => "")).slice(0, 300);
    let relayOk = res.ok;
    try { const j = JSON.parse(text); if (j && (j.success === false || j.success === "false")) relayOk = false; } catch { /* non-JSON body: HTTP status decides */ }
    return { ok: relayOk, detail: `HTTP ${res.status} ${text}`.trim() };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : "relay error" };
  }
}
