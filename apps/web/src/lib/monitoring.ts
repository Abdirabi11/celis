/**
 * Where errors go. Nothing is connected yet: Prompt 28 calls `setReporter` with Sentry, in
 * instrumentation.ts for the server and in instrumentation-client.ts for the browser. The DSN is a
 * setting then, never a part of the code.
 */
export interface ErrorContext {
  source: 'server' | 'page' | 'script';
  /** The page, without its search. */
  path?: string | undefined;
  route?: string;
}
export type Reporter = (error: unknown, context: ErrorContext) => void;

let reporter: Reporter | null = null;
export const setReporter = (next: Reporter | null) => {
  reporter = next;
};

/** Never throws: it runs while something else is failing already. */
export function captureError(error: unknown, context: ErrorContext): void {
  try {
    reporter?.(error, context);
  } catch {
    // Reporting is not worth a second error.
  }
}
