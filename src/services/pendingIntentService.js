/**
 * pendingIntentService.js
 * "What I was in the middle of doing when you asked me to sign in."
 *
 * A visitor can go a long way into a flow before hitting the one wall that
 * needs an account. Booking is the clearest case: pick an expert, open the
 * calendar, choose a day, choose a time — and only then does the flow need to
 * know who they are. Sending them to signup used to throw all of that away and
 * drop them on the dashboard, so finishing the booking meant navigating back to
 * the expert, reopening the calendar and re-picking the same slot from memory.
 *
 * The same wall sits in front of every other paid thing on the platform —
 * books, digital products, custom offerings and subscriptions — and they all
 * used to have the same problem: hit "Buy", get asked to sign up, and land on
 * a dashboard with no memory of what you were buying. They now park an intent
 * here too.
 *
 * So the flow parks its state here before handing off to signup/login, and
 * picks it back up on the way in. The auth pages only decide WHERE to go
 * (`intentDestination`); the flow itself reads the details, restores them, and
 * clears the intent once it has (`peekPendingIntent` + `clearPendingIntent`).
 *
 * sessionStorage, not localStorage: this is "finish the thing you just
 * started", scoped to the tab that started it. It also survives the full-page
 * reload of a Google sign-in redirect, which is the only navigation between
 * saving and consuming. A stale intent from a week ago resuming out of nowhere
 * would be worse than a lost one, hence the short TTL on top.
 */

const STORAGE_KEY = 'mindgigs_pending_intent';
const TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

/**
 * Parks an intent. Shapes:
 *   { type: 'booking',  expertId, expert, session, date, time }
 *   { type: 'purchase', kind: 'product' | 'subscription', expertId, expert, item }
 *   { type: 'book',     expertId, expert, book }
 *   { type: 'sell' }                                — "start selling" clicked while signed out
 *   { type: 'message', targetUser }                 — "Message X" on a profile, or a new-message email link
 *                                                     (targetUser omitted: just open the inbox)
 *
 * `expert`, `session`, `item` and `book` are the objects the destination page
 * needs as props — stored whole so the resume doesn't depend on the experts
 * list having loaded.
 *
 * 'purchase' covers digital products, custom offerings, books bought from the
 * profile page and subscriptions, because on the profile they all funnel
 * through the same two handlers. 'book' is the standalone book page, which has
 * its own route and its own free-download path.
 */
export function savePendingIntent(intent) {
  if (typeof window === 'undefined' || !intent?.type) return;
  try {
    let payload = JSON.stringify({ ...intent, savedAt: Date.now() });
    // An expert doc with an inlined image can be enormous, and blowing the
    // storage quota would lose the whole intent. The expert object is only a
    // fallback for when the experts list hasn't loaded — the id is what
    // actually resolves it — so drop it rather than the resume.
    if (payload.length > 200_000) {
      payload = JSON.stringify({ ...intent, expert: null, savedAt: Date.now() });
    }
    sessionStorage.setItem(STORAGE_KEY, payload);
  } catch (_) {
    // Storage disabled — the detour just won't resume. Never worth throwing
    // in the middle of someone's booking.
  }
}

/** The parked intent without consuming it, or null if absent or expired. */
export function peekPendingIntent(type = null) {
  if (typeof window === 'undefined') return null;
  try {
    const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
    if (!stored?.type || !stored?.savedAt) return null;
    if (Date.now() - stored.savedAt > TTL_MS) {
      clearPendingIntent();
      return null;
    }
    if (type && stored.type !== type) return null;
    return stored;
  } catch (_) {
    return null;
  }
}

/**
 * Drops the parked intent. Called by the flow that resumed it — only once it
 * has actually applied the state, so an interrupted return trip (a closed tab,
 * a back button) can still pick it up.
 */
export function clearPendingIntent() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch (_) {}
}

/**
 * Where an intent wants the visitor sent, as `nav()` arguments, or null when
 * there's nothing parked. Used by SignupPage and by App's post-login redirect
 * so both routes back into the flow agree on the destination.
 */
export function intentDestination() {
  const intent = peekPendingIntent();
  if (!intent) return null;
  if (intent.type === 'booking') {
    return ['booking', { expertId: intent.expertId, expert: intent.expert, session: intent.session }];
  }
  // Both profile-page purchase kinds resume on the profile itself — that is
  // where the order summary lives, and where the seller's other offerings are
  // if they change their mind on the way back.
  if (intent.type === 'purchase') {
    return ['public-profile', { expertId: intent.expertId, expert: intent.expert }];
  }
  if (intent.type === 'book') {
    return ['book-detail', { expertId: intent.expertId, expert: intent.expert, book: intent.book }];
  }
  // "Start selling" from a marketing page. There is no expert signup any more —
  // every account starts the same — so the click parks this and the finished
  // signup drops them straight into expert activation instead of on a generic
  // overview where they'd have to find the "Start selling" card themselves.
  if (intent.type === 'sell') {
    return ['dashboard', { section: 'become-expert' }];
  }
  // "Message X" pressed while signed out, or the link in a new-message email.
  // Dashboard clears it once the inbox is open.
  if (intent.type === 'message') {
    return ['dashboard', { section: 'messages', targetUser: intent.targetUser || null }];
  }
  return null;
}
