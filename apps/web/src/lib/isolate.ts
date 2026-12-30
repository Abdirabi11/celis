/** For a value inside a translated text: its direction does not mix with that of the sentence. */
export const isolate = (value: string, direction: 'ltr' | 'auto' = 'auto') =>
  `${direction === 'ltr' ? '\u2066' : '\u2068'}${value}\u2069`;
