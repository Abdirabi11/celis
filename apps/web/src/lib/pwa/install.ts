/** The browser's offer to install the app. Chrome and its relatives only, so not in lib.dom. */
export interface InstallEvent extends Event {
  prompt(): Promise<unknown>;
}
declare global {
  interface Window {
    celisInstall?: InstallEvent | undefined;
  }
}
/** On `window`, when there is an offer. */
export const INSTALL_OFFERED = 'celis:install';

const VISITS_KEY = 'celis_visits';
const ANSWER_KEY = 'celis_install_later';
const NEW_VISIT_AFTER_MS = 30 * 60_000;
const ASK_AGAIN_AFTER_MS = 90 * 24 * 3600_000;
/** People should know what Celis is before they are asked. */
const VISITS_NEEDED = 2;

/**
 * In <head>, because the offer often comes before React has started. It also keeps Chrome from
 * asking by itself at the first visit.
 */
function catchOffer(offered: string) {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    window.celisInstall = event as InstallEvent;
    window.dispatchEvent(new Event(offered));
  });
}
export const INSTALL_SCRIPT = `(${catchOffer.toString()})(${JSON.stringify(INSTALL_OFFERED)})`;

/** Counts a visit when the last page was opened long ago. Returns whether to offer the app. */
export function countVisit(storage: Storage, now = Date.now()): boolean {
  const [count = 0, lastSeen = 0] = (storage.getItem(VISITS_KEY) ?? '').split(' ').map(Number);
  const visits = now - lastSeen > NEW_VISIT_AFTER_MS ? count + 1 : count;
  storage.setItem(VISITS_KEY, `${String(visits)} ${String(now)}`);
  const refusedAt = Number(storage.getItem(ANSWER_KEY) ?? 0);
  return visits >= VISITS_NEEDED && now - refusedAt > ASK_AGAIN_AFTER_MS;
}
export const askLater = (storage: Storage, now = Date.now()) => {
  storage.setItem(ANSWER_KEY, String(now));
};
