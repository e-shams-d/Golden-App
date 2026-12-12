/**
 * The centre's trader password-recovery queue, and the two acts on an entry.
 *
 * A trader who forgot their password asks from the trader app; the request lands here. Staff
 * verify the person by calling the number shown — the one on record, never one the caller
 * offers — and then either set a temporary password (read out on that call) or dismiss the
 * request with a reason.
 *
 * **The `If-Match` comes from the server.** `readRecoveryRequest` returns the `ETag` the backend
 * published and both acts send it back unchanged, so two staff members working the queue at
 * once cannot both reset the same contact.
 *
 * Per-app, per `UI-ISO-001`: the trader bundle must not name these paths.
 */

import { createApiTransport } from "@gold/api-client";

import { readCsrfToken } from "./auth";

const transport = createApiTransport({ getCsrfToken: () => readCsrfToken() });

/** One waiting contact. Mirrors the published contract; no credential field exists. */
export type RecoveryRequest = Readonly<{
  trader_user_id: string;
  trader_id: string;
  trader_display_name: string;
  full_name: string;
  phone_number: string;
  status: string;
  requested_at: string;
  record_version: number;
}>;

export type RecoveryStateChange = Readonly<{
  trader_user_id: string;
  status: string;
  record_version: number;
  sessions_revoked: number;
}>;

export async function listRecoveryRequests(
  signal?: AbortSignal,
): Promise<readonly RecoveryRequest[]> {
  const response = await transport.request<{ requests: readonly RecoveryRequest[] }>({
    method: "GET",
    path: "/trader-password-recovery",
    ...(signal ? { signal } : {}),
  });
  return response.data.requests;
}

export async function readRecoveryRequest(
  traderUserId: string,
  signal?: AbortSignal,
): Promise<{ request: RecoveryRequest; ifMatch: string }> {
  const response = await transport.request<RecoveryRequest>({
    method: "GET",
    path: `/trader-password-recovery/${traderUserId}`,
    ...(signal ? { signal } : {}),
  });
  if (!response.etag) {
    throw new Error("the read returned no ETag, so no decision can be made safely");
  }
  return { request: response.data, ifMatch: response.etag };
}

/**
 * Set the contact's temporary password. Nothing comes back but the new state: the password is
 * chosen here and read out by the staff member, never returned by the server.
 */
export async function resetTraderPassword(
  traderUserId: string,
  ifMatch: string,
  newPassword: string,
  reason: string,
): Promise<RecoveryStateChange> {
  const response = await transport.request<
    RecoveryStateChange,
    { new_password: string; reason: string }
  >({
    method: "POST",
    path: `/trader-password-recovery/${traderUserId}/password-reset`,
    body: { new_password: newPassword, reason },
    ifMatch,
  });
  return response.data;
}

export async function dismissRecoveryRequest(
  traderUserId: string,
  ifMatch: string,
  reason: string,
): Promise<RecoveryStateChange> {
  const response = await transport.request<RecoveryStateChange, { reason: string }>({
    method: "POST",
    path: `/trader-password-recovery/${traderUserId}/dismiss`,
    body: { reason },
    ifMatch,
  });
  return response.data;
}

/**
 * A temporary password a person can read out over the phone.
 *
 * Ten characters from an alphabet without look-alikes (no 0/O, 1/l/I), grouped with a dash so
 * it can be said in two breaths. From `crypto.getRandomValues`, never `Math.random`.
 */
export function generateTemporaryPassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint8Array(10);
  globalThis.crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]);
  return `${chars.slice(0, 5).join("")}-${chars.slice(5).join("")}`;
}
