import { IntlMessageFormat } from 'intl-messageformat';

import { linkEmail } from './email.js';

import { moderationReasonText } from './index.js';

import type { EmailContent, Locale, ModerationReason } from './index.js';

/**
 * Notification texts, as ICU messages. A separate entry point
 * (`@celis/i18n/notifications`): only the API renders them, apps do not load the parser.
 *
 * Rules:
 * - `{title}` is the listing title, `{reason}` a full sentence from MODERATION_REASONS,
 *   `{date}` is DD/MM/YYYY.
 * - `sms` must fit 160 characters (so, en) or 134 (ar, two segments): no listing titles.
 * - In ICU, `'` before a brace starts a quotation. Write ’ in texts.
 *
 * TODO-L10N: Somali and Arabic strings need native-speaker review before launch.
 */
export interface NotificationCopy {
  title: string;
  body: string;
  sms?: string;
}

/** Same shape as NotificationContent in @celis/contracts (the API passes that in). */
export type RenderableNotification =
  | { type: 'listing_approved' | 'listing_auto_hidden'; listingId: string; title: string }
  | { type: 'listing_rejected'; listingId: string; title: string; reasonCode: ModerationReason }
  | {
      type: 'listing_expiring';
      listingId: string;
      title: string;
      expiresAt: string;
      canRenew: boolean;
    }
  | { type: 'listing_expired'; listingId: string; title: string; canRenew: boolean }
  | { type: 'report_resolved'; outcome: 'actioned' | 'dismissed' }
  | {
      type: 'account_strike';
      listingId: string;
      title: string;
      reasonCode: ModerationReason;
      strikes: number;
    }
  | {
      type: 'account_restricted';
      kind: 'limited' | 'suspended';
      reasonCode: ModerationReason;
      until: string | null;
    }
  | { type: 'account_banned'; reasonCode: ModerationReason }
  | { type: 'account_restored' }
  | { type: 'appeal_decided'; outcome: 'accepted' | 'rejected'; listingId: string | null }
  | { type: 'welcome' };

export const NOTIFICATION_MESSAGES: Record<
  RenderableNotification['type'],
  Record<Locale, NotificationCopy>
> = {
  listing_approved: {
    so: {
      title: 'Xayeysiiskaagu waa online',
      body: '“{title}” hadda waa laga arki karaa Celis.',
    },
    en: {
      title: 'Your listing is online',
      body: '“{title}” can now be seen on Celis.',
    },
    ar: {
      title: 'إعلانك منشور الآن',
      body: 'يمكن الآن رؤية «{title}» على Celis.',
    },
  },
  listing_rejected: {
    so: {
      title: 'Xayeysiiskaaga lama aqbalin',
      body: '“{title}”: {reason} Haddii aad u malaynayso in tani khalad tahay, racfaan ayaad ka qaadan kartaa.',
    },
    en: {
      title: 'Your listing was not accepted',
      body: '“{title}”: {reason} If you think this is a mistake, you can appeal.',
    },
    ar: {
      title: 'لم يُقبل إعلانك',
      body: '«{title}»: {reason} إذا كنت تعتقد أن هذا خطأ، يمكنك الاعتراض.',
    },
  },
  listing_expiring: {
    so: {
      title: 'Xayeysiiskaagu wuu dhacayaa dhowaan',
      body: '“{title}” wuxuu dhacayaa {date}. {canRenew, select, yes {Bilaash ku cusboonaysii si uu online u ahaado.} other {Ka dib mar kale ayaad dhigi kartaa.}}',
      sms: 'Celis: xayeysiiskaagu wuxuu dhacayaa {date}. {canRenew, select, yes {Bilaash ku cusboonaysii:} other {Eeg:}} {url}',
    },
    en: {
      title: 'Your listing expires soon',
      body: '“{title}” expires on {date}. {canRenew, select, yes {Renew it for free to keep it online.} other {You can post it again after that.}}',
      sms: 'Celis: your listing expires on {date}. {canRenew, select, yes {Renew it for free:} other {See it here:}} {url}',
    },
    ar: {
      title: 'ينتهي إعلانك قريبًا',
      body: 'ينتهي «{title}» في {date}. {canRenew, select, yes {جدّده مجانًا ليبقى منشورًا.} other {يمكنك نشره من جديد بعد ذلك.}}',
      sms: 'Celis: ينتهي إعلانك في {date}. {canRenew, select, yes {جدّده مجانًا:} other {شاهده:}} {url}',
    },
  },
  listing_expired: {
    so: {
      title: 'Xayeysiiskaagu wuu dhacay',
      body: 'Iibsadayaashu ma arki karaan “{title}”. {canRenew, select, yes {Bilaash ku cusboonaysii.} other {Mar kale dhig haddii aad weli iibinayso.}}',
    },
    en: {
      title: 'Your listing has expired',
      body: 'Buyers no longer see “{title}”. {canRenew, select, yes {Renew it for free.} other {Post it again if you are still selling it.}}',
    },
    ar: {
      title: 'انتهى إعلانك',
      body: 'لم يعد المشترون يرون «{title}». {canRenew, select, yes {جدّده مجانًا.} other {انشره من جديد إذا كنت ما زلت تبيعه.}}',
    },
  },
  listing_auto_hidden: {
    so: {
      title: 'Waxaan hubinaynaa xayeysiiskaaga',
      body: '“{title}” lama arki karo inta aan hubinayno. Waan ku soo ogeysiin doonnaa.',
    },
    en: {
      title: 'We are checking your listing',
      body: '“{title}” is offline while we check it. We will tell you the result.',
    },
    ar: {
      title: 'نراجع إعلانك',
      body: '«{title}» غير ظاهر أثناء المراجعة. سنخبرك بالنتيجة.',
    },
  },
  report_resolved: {
    so: {
      title: 'Waan eegnay warbixintaada',
      body: '{outcome, select, actioned {Mahadsanid. Tallaabo ayaan ka qaadnay.} other {Mahadsanid. Kama helin wax jebinaya shuruucda Celis.}}',
    },
    en: {
      title: 'We checked your report',
      body: '{outcome, select, actioned {Thank you. We took action.} other {Thank you. We found nothing that breaks the Celis rules.}}',
    },
    ar: {
      title: 'راجعنا بلاغك',
      body: '{outcome, select, actioned {شكرًا لك. لقد اتخذنا إجراءً.} other {شكرًا لك. لم نجد ما يخالف قواعد Celis.}}',
    },
  },
  account_strike: {
    so: {
      title: 'Digniin: waan ka saarnay xayeysiiskaaga',
      body: '“{title}”: {reason} {strikes, select, 1 {Tani waa digniintii koowaad. Mida labaad waxba ma dhigi kartid 7 maalmood.} other {Tani waa digniintii labaad: waxba ma dhigi kartid 7 maalmood. Mida saddexaad akoonka waa la xirayaa.}}',
    },
    en: {
      title: 'Warning: we removed your listing',
      body: '“{title}”: {reason} {strikes, select, 1 {This is your first warning. After a second one you cannot post for 7 days.} other {This is your second warning: you cannot post for 7 days. A third one bans your account.}}',
    },
    ar: {
      title: 'تحذير: أزلنا إعلانك',
      body: '«{title}»: {reason} {strikes, select, 1 {هذا تحذيرك الأول. بعد التحذير الثاني لا يمكنك النشر لمدة 7 أيام.} other {هذا تحذيرك الثاني: لا يمكنك النشر لمدة 7 أيام. التحذير الثالث يحظر حسابك.}}',
    },
  },
  account_restricted: {
    so: {
      title:
        '{kind, select, limited {Hadda waxba ma dhigi kartid} other {Akoonkaaga waa la hakiyay}}',
      body: '{reason} {hasEnd, select, yes {Waxay dhammaanaysaa {date}.} other {Waxay socotaa ilaa aan ka qaadno.}}',
    },
    en: {
      title: '{kind, select, limited {You cannot post for now} other {Your account is suspended}}',
      body: '{reason} {hasEnd, select, yes {This ends on {date}.} other {This lasts until we lift it.}}',
    },
    ar: {
      title: '{kind, select, limited {لا يمكنك النشر حاليًا} other {حسابك موقوف مؤقتًا}}',
      body: '{reason} {hasEnd, select, yes {ينتهي ذلك في {date}.} other {يستمر ذلك حتى نرفعه.}}',
    },
  },
  account_banned: {
    so: {
      title: 'Akoonkaaga waa la xiray',
      body: '{reason} Ma isticmaali kartid Celis mar dambe.',
      sms: 'Celis: akoonkaaga waa la xiray. {reason}',
    },
    en: {
      title: 'Your account is banned',
      body: '{reason} You can no longer use Celis.',
      sms: 'Celis: your account is banned. {reason}',
    },
    ar: {
      title: 'تم حظر حسابك',
      body: '{reason} لم يعد بإمكانك استخدام Celis.',
      sms: 'Celis: تم حظر حسابك. {reason}',
    },
  },
  account_restored: {
    so: {
      title: 'Akoonkaagu mar kale wuu shaqaynayaa',
      body: 'Celis sidii hore ayaad u isticmaali kartaa.',
    },
    en: {
      title: 'Your account works again',
      body: 'You can use Celis as before.',
    },
    ar: {
      title: 'حسابك يعمل من جديد',
      body: 'يمكنك استخدام Celis كما في السابق.',
    },
  },
  appeal_decided: {
    so: {
      title:
        '{outcome, select, accepted {Racfaankaaga waa la aqbalay} other {Racfaankaaga lama aqbalin}}',
      body: '{outcome, select, accepted {Waan beddelnay go’aankeennii.} other {Qof kale ayaa mar labaad eegay. Go’aanku isma beddelin, waana kama dambays.}}',
    },
    en: {
      title:
        '{outcome, select, accepted {We accepted your appeal} other {We did not accept your appeal}}',
      body: '{outcome, select, accepted {We changed our decision.} other {A second person looked at it. The decision stays the same and is final.}}',
    },
    ar: {
      title: '{outcome, select, accepted {قبلنا اعتراضك} other {لم نقبل اعتراضك}}',
      body: '{outcome, select, accepted {لقد غيّرنا قرارنا.} other {راجعه شخص آخر. القرار لم يتغير وهو نهائي.}}',
    },
  },
  welcome: {
    so: {
      title: 'Ku soo dhowow Celis',
      body: 'Wax ku iibso oo ku iibi agagaarkaaga. Alaabta arag ka hor intaadan lacag bixin. Celis marna koodhkaaga kuma weydiin doonto.',
    },
    en: {
      title: 'Welcome to Celis',
      body: 'Buy and sell near you. See the item before you pay. Celis never asks for your login code.',
    },
    ar: {
      title: 'مرحبًا بك في Celis',
      body: 'اشترِ وبِع بالقرب منك. شاهد السلعة قبل أن تدفع. لن تطلب منك Celis رمز الدخول أبدًا.',
    },
  },
};

const EMAIL_BUTTON: Record<'listing' | 'home', Record<Locale, string>> = {
  listing: { so: 'Eeg xayeysiiska', en: 'View listing', ar: 'عرض الإعلان' },
  home: { so: 'Fur Celis', en: 'Open Celis', ar: 'افتح Celis' },
};

export interface NotificationLink {
  /** Opens the app. */
  app: string;
  web: string;
}

/** What a notification opens. null: nothing in particular. */
export function notificationLink(
  content: RenderableNotification,
  webBaseUrl: string,
): NotificationLink | null {
  const id = 'listingId' in content ? content.listingId : null;
  return id === null ? null : { app: `celis://listing/${id}`, web: `${webBaseUrl}/listings/${id}` };
}

export interface RenderedNotification {
  title: string;
  body: string;
}

/** For the app and push messages. */
export function renderNotification(
  content: RenderableNotification,
  locale: Locale,
): RenderedNotification {
  const copy = NOTIFICATION_MESSAGES[content.type][locale];
  const values = valuesOf(content, locale);
  return { title: format(copy.title, locale, values), body: format(copy.body, locale, values) };
}

/** Throws for types that are never sent by SMS. */
export function renderNotificationSms(
  content: RenderableNotification,
  locale: Locale,
  webBaseUrl: string,
): string {
  const { sms } = NOTIFICATION_MESSAGES[content.type][locale];
  if (sms === undefined) throw new Error(`"${content.type}" has no SMS text`);
  const url = notificationLink(content, webBaseUrl)?.web ?? webBaseUrl;
  return format(sms, locale, { ...valuesOf(content, locale), url });
}

export function renderNotificationEmail(
  content: RenderableNotification,
  locale: Locale,
  webBaseUrl: string,
): EmailContent {
  const { title, body } = renderNotification(content, locale);
  const link = notificationLink(content, webBaseUrl);
  return linkEmail(locale, {
    subject: title,
    intro: body,
    button: EMAIL_BUTTON[link ? 'listing' : 'home'][locale],
    url: link?.web ?? webBaseUrl,
  });
}

type Values = Record<string, string>;

const yes = (value: boolean) => (value ? 'yes' : 'no');

function valuesOf(content: RenderableNotification, locale: Locale): Values {
  return {
    // Isolated, so that an English title does not turn an Arabic sentence around, and vice versa.
    ...('title' in content ? { title: `\u2068${content.title}\u2069` } : {}),
    ...('reasonCode' in content
      ? { reason: moderationReasonText(content.reasonCode, locale) }
      : {}),
    ...('outcome' in content ? { outcome: content.outcome } : {}),
    ...('canRenew' in content ? { canRenew: yes(content.canRenew) } : {}),
    ...('strikes' in content ? { strikes: String(content.strikes) } : {}),
    ...('kind' in content ? { kind: content.kind } : {}),
    ...('expiresAt' in content ? { date: formatDate(content.expiresAt) } : {}),
    ...('until' in content
      ? {
          hasEnd: yes(content.until !== null),
          date: content.until === null ? '' : formatDate(content.until),
        }
      : {}),
  };
}

/** DD/MM/YYYY in Mogadishu (UTC+3 all year), the same digits in every language. */
export function formatDate(iso: string): string {
  const local = new Date(Date.parse(iso) + 3 * 3_600_000).toISOString();
  return `${local.slice(8, 10)}/${local.slice(5, 7)}/${local.slice(0, 4)}`;
}

const parsed = new Map<string, IntlMessageFormat>();

function format(message: string, locale: Locale, values: Values): string {
  let compiled = parsed.get(message);
  if (!compiled) {
    // Texts are not HTML: "<" is an ordinary character.
    compiled = new IntlMessageFormat(message, locale, undefined, { ignoreTag: true });
    parsed.set(message, compiled);
  }
  // Throws when a value is missing.
  return String(compiled.format(values));
}
