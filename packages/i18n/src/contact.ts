import { formatMessage } from './sms.js';

import type { Locale } from './locales.js';

/**
 * Shown whenever a buyer gets a seller's number (blueprint §4.5), in this order.
 *
 * TODO-L10N: Somali and Arabic strings need native-speaker review before launch.
 */
export const SAFETY_TIPS = {
  meet_in_public: {
    so: 'Ku kulma goob dadweyne.',
    en: 'Meet in a public place.',
    ar: 'التقِ بالبائع في مكان عام.',
  },
  inspect_first: {
    so: 'Hubi alaabta ka hor intaadan lacagta bixin.',
    en: 'Inspect before you pay.',
    ar: 'افحص السلعة قبل أن تدفع.',
  },
  no_advance_payment: {
    so: 'Weligaa ha dirin EVC/Zaad ka hor intaadan arkin alaabta.',
    en: 'Never send EVC/Zaad before seeing the item.',
    ar: 'لا ترسل أبدًا أموالًا عبر EVC/Zaad قبل رؤية السلعة.',
  },
  never_share_pin: {
    so: 'Celis weligeed kuma weydiin doonto PIN-kaaga ama koodhkaaga OTP.',
    en: 'Celis will never ask for your PIN or OTP.',
    ar: 'لن يطلب منك Celis أبدًا الرقم السري أو رمز التحقق.',
  },
} as const satisfies Record<string, Record<Locale, string>>;

export type SafetyTipId = keyof typeof SAFETY_TIPS;

export function safetyTips(locale: Locale): { id: SafetyTipId; text: string }[] {
  return (Object.keys(SAFETY_TIPS) as SafetyTipId[]).map((id) => ({
    id,
    text: SAFETY_TIPS[id][locale],
  }));
}

/** First WhatsApp message from a buyer to a seller. TODO-L10N: native review, as above. */
export const WHATSAPP_MESSAGE: Record<Locale, string> = {
  so: 'Asc, waxaan xiiseynayaa alaabtaada ku jirta Celis: {title}\n{url}\nWeli ma la heli karaa?',
  en: 'Hello, I am interested in your listing on Celis: {title}\n{url}\nIs it still available?',
  ar: 'السلام عليكم، أنا مهتم بإعلانك على Celis: {title}\n{url}\nهل ما زال متوفرًا؟',
};

/** wa.me link that opens a chat with the finished message. `phone` is E.164. */
export function whatsappUrl(
  phone: string,
  locale: Locale,
  listing: { title: string; url: string },
): string {
  const text = formatMessage(WHATSAPP_MESSAGE[locale], listing);
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}
