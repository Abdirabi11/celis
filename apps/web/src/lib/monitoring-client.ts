import { useEffect } from 'react';

import { captureError } from './monitoring';

/** For error pages: React caught this error, so the browser does not tell anybody else. */
export function useReport(error: Error): void {
  useEffect(() => {
    captureError(error, { source: 'page', path: window.location.pathname });
  }, [error]);
}
