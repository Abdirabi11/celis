import { useEffect, useEffectEvent } from 'react';

import { SmsCode } from '../../modules/sms-code';

/** As in OTP_CODE_LENGTH of the API. */
export const CODE_LENGTH = 6;

/** The six digits in an SMS, in any language. */
export const codeInSms = (text: string): string | null =>
  /(?<!\d)\d{6}(?!\d)/.exec(text)?.[0] ?? null;

/**
 * Call it just before asking for a code: the SMS can be faster than the answer of the API. A phone
 * that cannot listen is no problem, the code can be typed.
 */
export async function listenForSms(): Promise<void> {
  await SmsCode?.start().catch(() => undefined);
}

/** Android asks the user whether we may read the SMS; `onCode` gets the code after a yes. */
export function useSmsCode(onCode: (code: string) => void) {
  const handle = useEffectEvent((text: string) => {
    const code = codeInSms(text);
    if (code) onCode(code);
  });
  useEffect(() => {
    const subscription = SmsCode?.addListener('onMessage', ({ text }) => {
      handle(text);
    });
    return () => {
      subscription?.remove();
      SmsCode?.stop().catch(() => undefined);
    };
  }, []);
}
