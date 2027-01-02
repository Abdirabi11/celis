import { useRef, useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, View } from 'react-native';

import type { ComponentRef, ReactNode } from 'react';

/** For screens with long forms: keeps its content above the keyboard, wherever it begins. */
export function AboveKeyboard({ children }: { children: ReactNode }) {
  const view = useRef<ComponentRef<typeof View>>(null);
  // The phone counts the keyboard from the very top, but there is a header above us.
  const [top, setTop] = useState(0);
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={top} style={styles.fill}>
      <View
        ref={view}
        onLayout={() => {
          view.current?.measureInWindow((_x, y) => {
            setTop(y);
          });
        }}
        style={styles.fill}
      >
        {children}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
