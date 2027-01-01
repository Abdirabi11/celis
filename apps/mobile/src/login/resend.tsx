import { useTranslations } from 'use-intl';

import { Button } from '../components/button';

import { useCountdown } from './use-countdown';

interface ResendProps {
  title: string;
  /** When it is allowed again. */
  nextAt: number;
  isLoading: boolean;
  onPress: () => void;
}

export function Resend({ title, nextAt, isLoading, onPress }: ResendProps) {
  const t = useTranslations('login');
  const seconds = useCountdown(nextAt);
  return (
    <Button
      testID="resend"
      variant="plain"
      title={seconds > 0 ? t('resendIn', { seconds }) : title}
      disabled={seconds > 0}
      isLoading={isLoading}
      onPress={onPress}
    />
  );
}
