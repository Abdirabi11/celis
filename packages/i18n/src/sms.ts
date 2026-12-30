import type { Locale } from './locales.js';

/**
 * Server-sent SMS copy. Placeholders use ICU-style `{name}` syntax.
 *
 * Rules for OTP texts:
 * - Start with the app name so people know who sent it.
 * - Put the code early (some phones show only the first line in notifications).
 * - Always say "never share this code" (blueprint §4.5: Celis never asks for your OTP).
 * - Keep Arabic short: non-Latin text is sent as UCS-2, 70 characters per SMS segment.
 *
 * TODO-L10N: Somali and Arabic strings need native-speaker review before launch.
 */
export const SMS_MESSAGES = {
  otp: {
    so: 'Celis: koodhkaagu waa {code}. Wuxuu dhacayaa {minutes} daqiiqo kadib. Koodhkan cidna ha la wadaagin.',
    en: 'Celis: your code is {code}. It expires in {minutes} minutes. Never share this code with anyone.',
    ar: 'Celis: رمزك هو {code}. ينتهي خلال {minutes} دقائق. لا تشارك هذا الرمز مع أحد.',
  },
} as const satisfies Record<string, Record<Locale, string>>;

export type SmsMessageKey = keyof typeof SMS_MESSAGES;

/** Replaces `{name}` placeholders. Throws if a placeholder has no value (catches copy typos in tests). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_match, name: string) => {
    const value = values[name];
    if (value === undefined) throw new Error(`Missing value for placeholder {${name}}`);
    return String(value);
  });
}

export function smsText(
  key: SmsMessageKey,
  locale: Locale,
  values: Record<string, string | number>,
): string {
  return formatMessage(SMS_MESSAGES[key][locale], values);
}

/** The OTP SMS in the user's language. */
export function otpSmsText(locale: Locale, code: string, ttlMinutes: number): string {
  return smsText('otp', locale, { code, minutes: ttlMinutes });
}
