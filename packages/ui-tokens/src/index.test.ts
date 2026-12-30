import { describe, expect, it } from 'vitest';

import { tailwindTheme } from './tailwind.js';

import { colors, textPairs, typeScale } from './index.js';

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [light = 0, dark = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe('colours', () => {
  it('are hex, which React Native reads too', () => {
    for (const value of Object.values(colors)) expect(value).toMatch(/^#[0-9a-f]{6}$/);
  });

  it.each(textPairs)('%s on %s can be read (WCAG AA)', (text, background) => {
    expect(contrast(colors[text], colors[background])).toBeGreaterThanOrEqual(4.5);
  });

  it('edges of inputs can be seen', () => {
    expect(contrast(colors.lineStrong, colors.surface)).toBeGreaterThanOrEqual(3);
  });
});

it('inputs do not make iOS zoom', () => {
  expect(typeScale.base[0]).toBeGreaterThanOrEqual(16);
});

it('makes a Tailwind theme', () => {
  const css = tailwindTheme();
  expect(css).toContain('--color-primary-soft-text: #0a4059;');
  expect(css).toContain('--spacing: 0.25rem;');
  expect(css).toContain('--radius-md: 10px;');
  expect(css).toContain('--text-sm: 0.875rem;\n  --text-sm--line-height: 1.25rem;');
});
