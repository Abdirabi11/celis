import { View } from 'react-native';

import { space } from '../theme';

import { Text } from './text';

/** What a screen asks for, and why. */
export function Heading({ title, text }: { title: string; text?: string }) {
  return (
    <View style={{ gap: space(1) }}>
      <Text size="xl" weight="bold" accessibilityRole="header">
        {title}
      </Text>
      {text ? <Text color="inkMuted">{text}</Text> : null}
    </View>
  );
}

/** Read out as soon as it appears. */
export function ErrorText({ children }: { children: string | undefined }) {
  if (!children) return null;
  return (
    <Text color="danger" accessibilityRole="alert" accessibilityLiveRegion="assertive">
      {children}
    </Text>
  );
}
