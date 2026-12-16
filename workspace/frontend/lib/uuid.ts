/**
 * A UUID for browser-side ids.
 *
 * `crypto.randomUUID()` only exists in a secure context (HTTPS, or localhost).
 * Self-hosted deployments commonly run over plain HTTP on an intranet IP, where
 * the whole `crypto.randomUUID` / `crypto.subtle` surface is missing — calling
 * it there throws "crypto.randomUUID is not a function" and breaks features
 * like taking over a shared browser tab. Fall back to a Math.random v4 id; these
 * ids are only client-side markers (lease tokens, drag ids, annotation ids), so
 * they need uniqueness within a session, not cryptographic strength.
 */
export function newUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  let r = '';
  for (let i = 0; i < 32; i++) r += Math.floor(Math.random() * 16).toString(16);
  return `${r.slice(0, 8)}-${r.slice(8, 12)}-4${r.slice(13, 16)}-8${r.slice(17, 20)}-${r.slice(20, 32)}`;
}
