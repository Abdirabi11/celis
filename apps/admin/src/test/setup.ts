import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach } from 'vitest';

afterEach(() => {
  // Before the page is gone: messages are kept outside of it, for the next one.
  toast.dismiss();
  cleanup();
});
