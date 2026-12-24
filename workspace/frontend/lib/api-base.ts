const HOSTED_API = 'https://workspace-endpoint.openagents.org';

/** Preview CSP permits assets on the backend origin and ticket path. The web
 * API proxy changes both, so ticket-scoped frames must use the direct endpoint.
 * Creating the preview ticket still uses the normal authenticated transport.
 */
export function getProjectPreviewUrl(path: string, apiBase = getApiBaseUrl()): string {
  return (apiBase === '/wsapi' ? HOSTED_API : apiBase) + path;
}

/** API traffic follows the page: the same origin proxies /v1 to the backend, so
 * a self-hosted deployment needs no API URL baked in at build time. Server-side
 * rendering has no origin and falls back to the configured (or hosted) API. */
export function getApiBaseUrl(
  configured = process.env.NEXT_PUBLIC_API_URL,
): string {
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }

  return (configured || HOSTED_API).replace(/\/+$/, '');
}
