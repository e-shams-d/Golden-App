/**
 * Password recovery for a trader who cannot sign in.
 *
 * Centre-assisted, because the platform has no approved SMS provider: the trader asks, a
 * staff member verifies them by calling the number already on record and reads out a
 * temporary password, and the trader replaces it here. Both calls are unauthenticated —
 * the person asking cannot sign in, which is why they are asking.
 *
 * **Per-app, per `UI-ISO-001`.** The admin app has its own recovery call for its own
 * audience; sharing a module would put one audience's paths one import away from the other.
 */

import { createApiTransport } from "@gold/api-client";

import { readCsrfToken } from "./auth";

const transport = createApiTransport({ getCsrfToken: () => readCsrfToken() });

/**
 * The centre's phone number, shown on the recovery screens.
 *
 * **PLACEHOLDER — replace with the centre's real number before going live.** The owner asked
 * for a random number for now (2026-12-12). Kept in one constant so the change is one line,
 * and written with Latin digits because it is something a person dials or copies.
 */
export const CENTRE_PHONE = "021-8800-4417";

/** `tel:` wants the digits alone. */
export const CENTRE_PHONE_HREF = `tel:${CENTRE_PHONE.replace(/\D/g, "")}`;

/**
 * Ask the centre to reset a forgotten password.
 *
 * Resolves the same way for a registered number and an unknown one: the server answers
 * `{accepted: true}` to both on purpose, so the screen can only say "if this number is
 * registered, the centre will call".
 */
export async function requestPasswordRecovery(phoneNumber: string): Promise<void> {
  await transport.request<{ accepted: boolean }, { phone_number: string }>({
    method: "POST",
    path: "/auth/trader/recovery-requests",
    body: { phone_number: phoneNumber },
  });
}

/**
 * Replace the temporary password the centre gave with one only the trader knows.
 *
 * Returns nothing usable as access: no session is issued, and the person signs in normally
 * afterwards. A 401 is one answer for three causes — wrong number, wrong temporary password,
 * or an account nobody reset — and the screen must not guess which.
 */
export async function recoverTraderPassword(
  phoneNumber: string,
  temporaryPassword: string,
  newPassword: string,
): Promise<void> {
  await transport.request<
    { recovered: boolean },
    { phone_number: string; current_password: string; new_password: string }
  >({
    method: "POST",
    path: "/auth/trader/recover-password",
    body: {
      phone_number: phoneNumber,
      current_password: temporaryPassword,
      new_password: newPassword,
    },
  });
}
