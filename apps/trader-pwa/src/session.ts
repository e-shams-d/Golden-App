/**
 * The trader's session, loaded at runtime.
 *
 * `traderAuthAdapter` has existed since slice 9 with a complete `loadSession`, and it was
 * **exported and imported nowhere** — the same gap the admin app had until slice 10D, left
 * on this side because no trader screen needed it yet. It needed it the moment somebody
 * tried to sign in: the home page showed a shell with no way to reach `/login`, so a
 * goldsmith arriving at the application had nowhere to go.
 *
 * Deliberately mirrors `apps/admin-web/src/session.ts` rather than sharing with it.
 * `UI-ISO-001` requires that neither bundle contain the other's endpoint paths, and a
 * shared module holding both would put the admin session route into this bundle.
 */

import type { SessionSnapshot } from "@gold/auth-client";

import { traderAuthAdapter } from "./auth";

export type TraderSession =
  | { readonly kind: "loading" }
  | { readonly kind: "anonymous" }
  | { readonly kind: "signed-in"; readonly subjectId: string };

/**
 * The last answer `loadTraderSession` gave in this tab, or `null` before the first.
 *
 * **Why a screen remembers it.** Every trader page mounts its own `TraderShell`, and the
 * shell draws the bottom navigation only for a signed-in session. Starting each page at
 * "loading" made the navigation vanish and reappear on every move between tabs, for as long
 * as the session request took. Starting from the last answer keeps it in place while the
 * request runs again; the fresh answer still replaces it, so a session that ended shows as
 * ended one request later. **It is not authority**: it decides what is drawn, never what is
 * allowed, and every API call is still checked by the server.
 *
 * Held only in this tab's memory: never in storage, and never on the server, where module
 * state would be shared between people.
 */
let lastKnown: TraderSession | null = null;

/** The session to draw before this page's own request answers. */
export function lastKnownTraderSession(): TraderSession {
  return lastKnown ?? { kind: "loading" };
}

/** Called on sign-in and sign-out, so the next page asks rather than remembers. */
export function forgetTraderSession(): void {
  lastKnown = null;
}

export async function loadTraderSession(signal?: AbortSignal): Promise<TraderSession> {
  const snapshot: SessionSnapshot = await traderAuthAdapter.loadSession(signal);

  const session: TraderSession =
    snapshot.state !== "authenticated" || !snapshot.identity
      ? { kind: "anonymous" }
      : { kind: "signed-in", subjectId: snapshot.identity.subjectId };
  if (typeof window !== "undefined") lastKnown = session;
  return session;
}
