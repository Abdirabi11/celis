import { colors, fontWeights, radii, spacingUnit, tapTarget, typeScale } from './index.js';

const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
/** Relative to the browser's text size, which people may have changed. */
const rem = (pixels: number) => `${String(pixels / 16)}rem`;

/** The tokens as a Tailwind 4 theme. Tailwind's own colours, radii and sizes are taken away. */
export function tailwindTheme(): string {
  const lines = [
    '--color-*: initial;',
    '--color-transparent: transparent;',
    '--color-current: currentcolor;',
    ...Object.entries(colors).map(([name, value]) => `--color-${kebab(name)}: ${value};`),
    `--spacing: ${rem(spacingUnit)};`,
    `--spacing-tap: ${rem(tapTarget)};`,
    '--radius-*: initial;',
    ...Object.entries(radii).map(([name, value]) => `--radius-${name}: ${String(value)}px;`),
    '--text-*: initial;',
    ...Object.entries(typeScale).flatMap(([name, [size, lineHeight]]) => [
      `--text-${name}: ${rem(size)};`,
      `--text-${name}--line-height: ${rem(lineHeight)};`,
    ]),
    '--font-weight-*: initial;',
    ...Object.entries(fontWeights).map(
      ([name, value]) => `--font-weight-${name}: ${String(value)};`,
    ),
  ];
  return `/* Written by "pnpm --filter @celis/ui-tokens build" from src/index.ts. */\n@theme {\n${lines
    .map((line) => `  ${line}`)
    .join('\n')}\n}\n`;
}
