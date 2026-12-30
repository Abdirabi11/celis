import { parsePhone } from '@celis/contracts/phone';

const OPERATOR_NAMES: Partial<Record<string, string>> = {
  hormuud: 'Hormuud',
  telesom: 'Telesom',
  somtel: 'Somtel',
  golis: 'Golis',
  somnet: 'Somnet',
  nationlink: 'NationLink',
};

/** The network of a number, from its first two digits on. null: unknown, or too early to say. */
export function operatorHint(typed: string): string | null {
  const whole = parsePhone(typed);
  if (whole.ok) return OPERATOR_NAMES[whole.operator] ?? null;
  // Filled up with zeros: only the first digits decide.
  for (let zeros = 1; zeros <= 7; zeros++) {
    const parsed = parsePhone(typed + '0'.repeat(zeros));
    if (parsed.ok) return OPERATOR_NAMES[parsed.operator] ?? null;
  }
  return null;
}
