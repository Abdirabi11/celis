import { cn } from '@/lib/utils';
import type { AppEnv } from '@/server/config';

const LOOK: Record<AppEnv, { text: string; className: string }> = {
  development: { text: 'DEV', className: 'bg-emerald-700 text-white' },
  staging: { text: 'STAGING', className: 'bg-amber-300 text-amber-950' },
  production: { text: 'PROD', className: 'bg-red-700 text-white' },
};

/** So that nobody bans a real person while they think they are testing. */
export function EnvBadge({ env }: { env: AppEnv }) {
  const { text, className } = LOOK[env];
  return (
    <span
      data-testid="env-badge"
      className={cn('rounded-sm px-2 py-0.5 text-xs font-bold tracking-wide', className)}
    >
      {text}
    </span>
  );
}
