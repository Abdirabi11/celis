import { requireOptionalNativeModule } from 'expo';

import type { NativeModule } from 'expo';

declare class SmsCodeModule extends NativeModule<{ onMessage: (event: { text: string }) => void }> {
  /** Listens for five minutes. Calling it again starts over. */
  start(): Promise<void>;
  stop(): Promise<void>;
}

/** Null on iOS, where the keyboard offers the code by itself. */
export const SmsCode = requireOptionalNativeModule<SmsCodeModule>('SmsCode');
