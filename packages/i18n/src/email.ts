import { formatMessage } from './sms.js';

import { textDirection } from './index.js';

import type { Locale } from './index.js';

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

/** `login` signs in (or up); `link` adds the address to an existing account. */
export type MagicLinkPurpose = 'login' | 'link';

interface MagicLinkCopy {
  subject: string;
  intro: string;
  button: string;
  expiry: string;
  fallback: string;
  ignore: string;
}

/** TODO-L10N: Somali and Arabic strings need native-speaker review before launch. */
export const MAGIC_LINK_MESSAGES: Record<MagicLinkPurpose, Record<Locale, MagicLinkCopy>> = {
  login: {
    so: {
      subject: 'Gal Celis',
      intro: 'Taabo badhanka si aad u gasho Celis.',
      button: 'Gal Celis',
      expiry: 'Xiriiriyahani wuxuu shaqaynayaa {minutes} daqiiqo, hal mar oo keliya.',
      fallback: 'Haddii badhanku shaqayn waayo, ku fur xiriiriyahan biraawsarkaaga:',
      ignore: 'Haddii aanad codsan, iska dhaaf iimaylkan. Xiriiriyahan cidna ha la wadaagin.',
    },
    en: {
      subject: 'Sign in to Celis',
      intro: 'Tap the button to sign in to Celis.',
      button: 'Sign in to Celis',
      expiry: 'This link works once, for {minutes} minutes.',
      fallback: 'If the button does not work, open this link in your browser:',
      ignore: 'If you did not ask for this, ignore this email. Never share this link with anyone.',
    },
    ar: {
      subject: 'تسجيل الدخول إلى Celis',
      intro: 'اضغط على الزر لتسجيل الدخول إلى Celis.',
      button: 'تسجيل الدخول',
      expiry: 'يعمل هذا الرابط مرة واحدة ولمدة {minutes} دقيقة.',
      fallback: 'إذا لم يعمل الزر، فافتح هذا الرابط في المتصفح:',
      ignore: 'إذا لم تطلب ذلك، فتجاهل هذه الرسالة. لا تشارك هذا الرابط مع أحد.',
    },
  },
  link: {
    so: {
      subject: 'Xaqiiji iimaylkaaga Celis',
      intro: 'Taabo badhanka si aad iimaylkan ugu darto akoonkaaga Celis.',
      button: 'Xaqiiji iimaylka',
      expiry: 'Xiriiriyahani wuxuu shaqaynayaa {minutes} daqiiqo, hal mar oo keliya.',
      fallback: 'Haddii badhanku shaqayn waayo, ku fur xiriiriyahan biraawsarkaaga:',
      ignore: 'Haddii aanad codsan, iska dhaaf iimaylkan. Xiriiriyahan cidna ha la wadaagin.',
    },
    en: {
      subject: 'Confirm your email for Celis',
      intro: 'Tap the button to add this email address to your Celis account.',
      button: 'Confirm email',
      expiry: 'This link works once, for {minutes} minutes.',
      fallback: 'If the button does not work, open this link in your browser:',
      ignore: 'If you did not ask for this, ignore this email. Never share this link with anyone.',
    },
    ar: {
      subject: 'أكّد بريدك الإلكتروني في Celis',
      intro: 'اضغط على الزر لإضافة هذا البريد الإلكتروني إلى حسابك في Celis.',
      button: 'تأكيد البريد الإلكتروني',
      expiry: 'يعمل هذا الرابط مرة واحدة ولمدة {minutes} دقيقة.',
      fallback: 'إذا لم يعمل الزر، فافتح هذا الرابط في المتصفح:',
      ignore: 'إذا لم تطلب ذلك، فتجاهل هذه الرسالة. لا تشارك هذا الرابط مع أحد.',
    },
  },
};

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Magic-link email. Table layout, inline styles, no images or web fonts, so it
 * is small and renders in old clients. Direction is set with `dir` and `align`
 * on the elements themselves: many clients drop <html>, <body> and logical CSS.
 */
export function magicLinkEmail(
  locale: Locale,
  purpose: MagicLinkPurpose,
  values: { url: string; ttlMinutes: number },
): EmailContent {
  const copy = MAGIC_LINK_MESSAGES[purpose][locale];
  const expiry = formatMessage(copy.expiry, { minutes: values.ttlMinutes });
  const dir = textDirection(locale);
  const align = dir === 'rtl' ? 'right' : 'left';
  const url = escapeHtml(values.url);
  const paragraph = (content: string, style = '') =>
    `<p dir="${dir}" style="margin:0 0 16px;text-align:${align};${style}">${content}</p>`;

  const html = `<!DOCTYPE html>
<html lang="${locale}" dir="${dir}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(copy.subject)}</title></head>
<body style="margin:0;padding:0;background:#f5f5f4">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="${dir}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="${dir}" style="max-width:480px;background:#ffffff;border-radius:8px"><tr><td dir="${dir}" align="${align}" style="padding:24px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1c1917">
${paragraph('<strong>Celis</strong>', 'font-size:20px;')}
${paragraph(escapeHtml(copy.intro))}
${paragraph(`<a href="${url}" style="display:inline-block;padding:12px 24px;background:#1c1917;color:#ffffff;text-decoration:none;border-radius:6px">${escapeHtml(copy.button)}</a>`)}
${paragraph(escapeHtml(expiry))}
${paragraph(escapeHtml(copy.fallback), 'font-size:14px;color:#57534e;')}
<p dir="ltr" style="margin:0 0 16px;text-align:${align};font-size:12px;word-break:break-all"><a href="${url}" style="color:#1c1917">${url}</a></p>
${paragraph(escapeHtml(copy.ignore), 'font-size:14px;color:#57534e;')}
</td></tr></table>
</td></tr></table>
</body>
</html>
`;
  const text = ['Celis', copy.intro, values.url, expiry, copy.ignore].join('\n\n');
  return { subject: copy.subject, html, text };
}
