/**
 * Reload this tab onto the build the server is now serving.
 *
 * Kept as its own module so the update watcher can be tested: jsdom makes
 * `window.location` unforgeable, so the navigation itself cannot be spied on.
 */
export function reloadPage(): void {
  window.location.reload();
}
