/** Runs once when the server starts: a wrong setting stops it here, not at the first sign-in. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { getConfig } = await import('./server/config');
  getConfig();
}
