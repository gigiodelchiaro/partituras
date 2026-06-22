/** URL-safe random tokens for sessions, invites and share links. */
export function randomToken(bytes = 32): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  // base64url without padding — compact and safe in URLs/cookies.
  return Buffer.from(buf).toString("base64url");
}
