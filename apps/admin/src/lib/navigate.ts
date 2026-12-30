/** Loads the page anew, so that nothing of the last user stays in memory. */
export function loadPage(path: string): void {
  window.location.assign(path);
}
