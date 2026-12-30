import type { Locale } from './locales.js';

/**
 * DRAFTS, so that the pages, links and versions work. A lawyer has to write the real documents
 * (Data Protection Act 2023, blueprint §1.6). Written in Somali first; bump LEGAL_VERSIONS in
 * @celis/contracts together with every change of the text.
 */
export interface LegalDocument {
  title: string;
  sections: { heading: string; text: string }[];
}

export const LEGAL_DOCUMENTS: Record<'terms' | 'privacy', Record<Locale, LegalDocument>> = {
  terms: {
    so: {
      title: 'Shuruudaha isticmaalka',
      sections: [
        {
          heading: 'Waa maxay Celis',
          text: 'Celis waa meel dadku ku xayeysiiyaan alaab la isticmaalay. Celis qayb kama aha iibka: lacag ma qaado, alaabna ma keento.',
        },
        {
          heading: 'Akoonkaaga',
          text: 'Isticmaal lambarkaaga ama emailkaaga. Koodhka gelitaanka cidna ha la wadaagin.',
        },
        {
          heading: 'Xayeysiisyada',
          text: 'Xayeysii kaliya alaab aad leedahay oo la oggol yahay. Celis way ka saari kartaa xayeysiisyada jebiya xeerarka.',
        },
        {
          heading: 'Iibsashada',
          text: 'Alaabta marka hore arag, kadib bixi lacagta. Heshiisku waa mid u dhexeeya iibiyaha iyo iibsadaha.',
        },
      ],
    },
    en: {
      title: 'Terms of use',
      sections: [
        {
          heading: 'What Celis is',
          text: 'Celis is a place where people advertise second-hand things. Celis is not part of the sale: it takes no money and delivers nothing.',
        },
        {
          heading: 'Your account',
          text: 'Use your own phone number or email. Never share your sign-in code with anyone.',
        },
        {
          heading: 'Listings',
          text: 'Only list things that you own and that are allowed. Celis can remove listings that break the rules.',
        },
        {
          heading: 'Buying',
          text: 'See the item first, then pay. The deal is between the seller and the buyer.',
        },
      ],
    },
    ar: {
      title: 'شروط الاستخدام',
      sections: [
        {
          heading: 'ما هو Celis',
          text: 'Celis مكان يعلن فيه الناس عن أغراض مستعملة. لا يشارك Celis في البيع: لا يستلم أموالًا ولا يوصل شيئًا.',
        },
        {
          heading: 'حسابك',
          text: 'استخدم رقم هاتفك أو بريدك الإلكتروني. لا تشارك رمز الدخول مع أحد.',
        },
        {
          heading: 'الإعلانات',
          text: 'أعلن فقط عن أغراض تملكها ومسموح بها. يمكن لـ Celis حذف الإعلانات التي تخالف القواعد.',
        },
        {
          heading: 'الشراء',
          text: 'عاين السلعة أولًا ثم ادفع. الاتفاق بين البائع والمشتري.',
        },
      ],
    },
  },
  privacy: {
    so: {
      title: 'Asturnaanta xogta',
      sections: [
        {
          heading: 'Xogta aan kaydinno',
          text: 'Lambarkaaga ama emailkaaga, magacaaga, xayeysiisyadaada, iyo qalabka aad ku gashay.',
        },
        {
          heading: 'Sababta',
          text: 'Si aad akoonkaaga u gasho, si iibsadayaashu kuula soo xiriiraan, iyo si aan khiyaanada uga hortagno.',
        },
        {
          heading: 'Cidda aragta',
          text: 'Lambarkaaga waxaa arka kaliya qof galay oo taabta "Muuji lambarka". Goobtaada saxda ah lama muujiyo.',
        },
        {
          heading: 'Xuquuqdaada',
          text: 'Mar kasta waxaad soo dejisan kartaa xogtaada ama tirtiri kartaa akoonkaaga, bogga Akoonka.',
        },
      ],
    },
    en: {
      title: 'Privacy policy',
      sections: [
        {
          heading: 'What we store',
          text: 'Your phone number or email, your name, your listings, and the devices you signed in on.',
        },
        {
          heading: 'Why',
          text: 'So that you can sign in, so that buyers can reach you, and to prevent fraud.',
        },
        {
          heading: 'Who sees it',
          text: 'Only people who are signed in and tap "Show number" see your phone number. Your exact location is never shown.',
        },
        {
          heading: 'Your rights',
          text: 'You can download your data or delete your account at any time, on the Account page.',
        },
      ],
    },
    ar: {
      title: 'سياسة الخصوصية',
      sections: [
        {
          heading: 'ما الذي نحفظه',
          text: 'رقم هاتفك أو بريدك الإلكتروني، واسمك، وإعلاناتك، والأجهزة التي سجلت الدخول منها.',
        },
        {
          heading: 'لماذا',
          text: 'لكي تتمكن من تسجيل الدخول، ولكي يتواصل المشترون معك، ولمنع الاحتيال.',
        },
        {
          heading: 'من يراها',
          text: 'لا يرى رقم هاتفك إلا من سجل الدخول وضغط على «إظهار الرقم». لا يظهر موقعك الدقيق أبدًا.',
        },
        {
          heading: 'حقوقك',
          text: 'يمكنك تنزيل بياناتك أو حذف حسابك في أي وقت من صفحة الحساب.',
        },
      ],
    },
  },
};
