import type { Locale } from './locales.js';

/**
 * Why a listing was refused, removed or an account restricted, as the seller
 * reads it. Keys: MODERATION_REASON_CODES in @celis/contracts (the API's tests
 * check that both lists match).
 *
 * TODO-L10N: Somali and Arabic strings need native-speaker review before launch.
 */
export const MODERATION_REASONS = {
  prohibited_item: {
    so: 'Alaabtan laguma iibin karo Celis.',
    en: 'This item cannot be sold on Celis.',
    ar: 'لا يمكن بيع هذه السلعة على Celis.',
  },
  counterfeit: {
    so: 'Alaabtu waxay u muuqataa mid been abuur ah.',
    en: 'The item appears to be a counterfeit or a copy.',
    ar: 'يبدو أن السلعة مقلدة أو غير أصلية.',
  },
  misleading_price: {
    so: 'Qiimuhu sax ma aha. Qor qiimaha dhabta ah ee alaabta.',
    en: 'The price is misleading. Enter the real price of the item.',
    ar: 'السعر مضلل. اكتب السعر الحقيقي للسلعة.',
  },
  wrong_category: {
    so: 'Xayeysiisku wuxuu ku jiraa qayb khaldan. Dooro qaybta saxda ah.',
    en: 'The listing is in the wrong category. Choose the right one.',
    ar: 'الإعلان في فئة غير صحيحة. اختر الفئة المناسبة.',
  },
  poor_photos: {
    so: 'Sawirradu si fiican uma muujinayaan alaabta. Ku dar sawirro cad oo adigu aad qaadday.',
    en: 'The photos do not show the item clearly. Add clear photos you took yourself.',
    ar: 'الصور لا تُظهر السلعة بوضوح. أضف صورًا واضحة التقطتها بنفسك.',
  },
  contact_in_text: {
    so: 'Ha ku qorin taleefan, email ama link qoraalka ama sawirrada.',
    en: 'Do not put phone numbers, email addresses or links in the text or photos.',
    ar: 'لا تضع أرقام هواتف أو عناوين بريد إلكتروني أو روابط في النص أو الصور.',
  },
  duplicate: {
    so: 'Xayeysiiskan hore ayaa loo dhigay.',
    en: 'This item is already listed.',
    ar: 'هذه السلعة معلن عنها بالفعل.',
  },
  scam_suspected: {
    so: 'Xayeysiiskan ama akoonkan wuxuu u muuqdaa khiyaano.',
    en: 'This looks like a scam.',
    ar: 'يبدو هذا احتيالًا.',
  },
  offensive: {
    so: 'Waxaa ku jira qoraal ama sawirro aflagaado ah.',
    en: 'It contains offensive text or photos.',
    ar: 'يحتوي على نصوص أو صور مسيئة.',
  },
  other: {
    so: 'Waxay jebinaysaa shuruucda Celis.',
    en: 'It breaks the Celis rules.',
    ar: 'يخالف قواعد Celis.',
  },
} as const satisfies Record<string, Record<Locale, string>>;

export type ModerationReason = keyof typeof MODERATION_REASONS;

export function moderationReasonText(reason: ModerationReason, locale: Locale): string {
  return MODERATION_REASONS[reason][locale];
}
