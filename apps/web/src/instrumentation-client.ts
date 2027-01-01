// Runs in the browser before React starts.
import { captureError } from './lib/monitoring';

const report = (error: unknown) => {
  captureError(error, { source: 'script', path: window.location.pathname });
};
window.addEventListener('error', ({ error }) => {
  report(error);
});
window.addEventListener('unhandledrejection', ({ reason }) => {
  report(reason);
});
