import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { colors, logical, radii, space, tapTarget } from '../theme';

import { Icon } from './icon';
import { Text } from './text';

import type { ReactNode } from 'react';

interface SheetProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Stays in view below what scrolls. */
  footer?: ReactNode;
}

/** Comes up from below, over the screen. Render it only while it is open. */
export function Sheet({ title, onClose, children, footer }: SheetProps) {
  const t = useTranslations('actions');
  const { bottom } = useSafeAreaInsets();
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.screen}>
        <Pressable accessible={false} onPress={onClose} style={styles.behind} />
        <View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: bottom }]}>
          <View style={styles.head}>
            <Text size="lg" weight="semibold" accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
            <Pressable
              testID="close"
              accessibilityRole="button"
              accessibilityLabel={t('close')}
              onPress={onClose}
              style={styles.close}
            >
              <Icon name="close" />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            {children}
          </ScrollView>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'flex-end' },
  behind: { ...logical.fill, backgroundColor: colors.ink, opacity: 0.5 },
  sheet: {
    maxHeight: '88%',
    borderTopStartRadius: radii.lg,
    borderTopEndRadius: radii.lg,
    backgroundColor: colors.surface,
  },
  head: { flexDirection: 'row', alignItems: 'center', paddingStart: space(4) },
  title: { flex: 1 },
  close: {
    width: tapTarget + space(2),
    height: tapTarget + space(2),
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { gap: space(4), padding: space(4), paddingTop: 0 },
  footer: { padding: space(4), borderTopWidth: 1, borderColor: colors.line },
});
