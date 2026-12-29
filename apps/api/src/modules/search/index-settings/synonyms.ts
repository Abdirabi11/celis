/**
 * Words that mean the same in search: each group is Somali / English / Arabic.
 * After a change: `pnpm --filter @celis/api search:reindex`, or restart the worker.
 *
 * TODO(native review): DRAFT. Every Somali and Arabic word needs a check by a
 * native speaker, and the list needs the words sellers in Mogadishu really use.
 */
export const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ['taleefan', 'telefoon', 'mobeyl', 'phone', 'mobile', 'smartphone', 'هاتف', 'جوال', 'موبايل'],
  ['laabtob', 'laptop', 'notebook', 'لابتوب'],
  ['kombiyuutar', 'computer', 'pc', 'desktop', 'كمبيوتر', 'حاسوب'],
  ['taableet', 'tablet', 'تابلت'],
  ['telefishin', 'tv', 'television', 'تلفزيون', 'تلفاز'],
  ['kaamirad', 'camera', 'كاميرا'],
  ['sameecad', 'headphones', 'earphones', 'سماعة', 'سماعات'],
  ['jaarjar', 'charger', 'شاحن'],
  ['baytari', 'battery', 'بطارية'],
  ['jenereetar', 'matoor', 'generator', 'مولد'],
  ['qoraxda', 'solar', 'شمسي', 'شمسية'],
  ['marawaxad', 'fan', 'مروحة'],
  ['qaboojiye', 'talaagad', 'fridge', 'refrigerator', 'ثلاجة'],
  ['dharmayre', 'washing machine', 'غسالة'],
  ['sariir', 'bed', 'سرير'],
  ['joodari', 'mattress', 'مرتبة'],
  ['kursi', 'chair', 'كرسي'],
  ['miis', 'table', 'طاولة'],
  ['fadhi', 'sofa', 'couch', 'كنبة'],
  ['armaajo', 'wardrobe', 'cupboard', 'خزانة', 'دولاب'],
  ['roog', 'carpet', 'rug', 'سجادة'],
  ['buug', 'buugaag', 'book', 'books', 'كتاب', 'كتب'],
  ['dhar', 'clothes', 'ملابس'],
  ['kabo', 'shoes', 'أحذية', 'حذاء'],
  ['shaadh', 'shaati', 'shirt', 'قميص'],
  ['surwaal', 'trousers', 'pants', 'بنطلون'],
  ['cabaayad', 'abaya', 'عباية'],
  ['jilbaab', 'jilbab', 'جلباب'],
  ['cusub', 'new', 'جديد'],
];

/** Every word of a group finds all the others. */
export function buildSynonyms(
  groups: readonly (readonly string[])[] = SYNONYM_GROUPS,
): Record<string, string[]> {
  const synonyms = new Map<string, Set<string>>();
  for (const group of groups) {
    for (const word of group) {
      const others = synonyms.get(word) ?? new Set<string>();
      for (const other of group) if (other !== word) others.add(other);
      synonyms.set(word, others);
    }
  }
  return Object.fromEntries([...synonyms].map(([word, others]) => [word, [...others]]));
}
