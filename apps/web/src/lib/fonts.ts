import localFont from 'next/font/local';

// Variable fonts, already cut down to the letters of one script: 48 KB together (a test checks it).
// The browser loads a font only when the page has letters from its unicode-range.

export const latin = localFont({
  src: '../fonts/figtree-latin.woff2',
  variable: '--font-latin',
  weight: '300 900',
  display: 'swap',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+D, U+20-7E, U+A0-AC, U+AE-FF, U+131, U+152-153, U+2C6, U+2DA, U+2DC, U+2013-2014, U+2018-201A, U+201C-201E, U+2022, U+2026, U+2039-203A, U+20AC, U+2122, U+2212',
    },
  ],
});

export const arabic = localFont({
  src: '../fonts/cairo-arabic.woff2',
  variable: '--font-arabic',
  weight: '200 1000',
  display: 'swap',
  // Only Arabic pages need it.
  preload: false,
  // Its fallback would take the Latin letters away from the Latin font.
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+600-6FF, U+FB50-FDFF, U+FE70-FEFC' }],
});
