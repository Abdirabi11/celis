// Written by hand: React Native's URL and URLSearchParams are incomplete.

const encode = (name: string, value: string | number | boolean) =>
  `${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`;

function pairs(name: string, value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value.flatMap((item) => pairs(name, item));
  if (typeof value === 'object') {
    // { attrs: { brand: 'tecno' } } → attrs[brand]=tecno
    return Object.entries(value).flatMap(([key, item]) => pairs(`${name}[${key}]`, item));
  }
  return [encode(name, value as string | number | boolean)];
}

export function buildUrl(
  baseUrl: string,
  template: string,
  path: Record<string, unknown> = {},
  query: Record<string, unknown> = {},
): string {
  const filled = template.replace(/\{(\w+)\}/g, (_match, name: string) => {
    const value = path[name];
    if (typeof value !== 'string' || value === '') throw new TypeError(`Missing path.${name}`);
    return encodeURIComponent(value);
  });
  const search = Object.entries(query).flatMap(([name, value]) => pairs(name, value));
  return `${baseUrl.replace(/\/+$/, '')}${filled}${search.length > 0 ? `?${search.join('&')}` : ''}`;
}
