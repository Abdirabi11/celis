import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import type { Field } from '@celis/selling/form';

import { Checkbox } from '../components/checkbox';
import { Chip } from '../components/chip';
import { ErrorText } from '../components/heading';
import { Icon } from '../components/icon';
import { Input } from '../components/input';
import { Options } from '../components/options';
import { Sheet } from '../components/sheet';
import { Text } from '../components/text';
import { colors, radii, space, tapTarget } from '../theme';

import { useProblem, useSelling } from './context';

import type { InputProps } from '../components/input';
import type { ReactNode } from 'react';

/** More than this do not fit next to each other on a small screen: they get a list of their own. */
const MAX_CHIPS = 4;

export interface Choice {
  value: string;
  label: string;
}
interface FieldProps {
  field: Field;
  label: string;
  hint?: string;
}

function Place({ field, children }: { field: Field; children: ReactNode }) {
  const { onPlaced } = useSelling();
  return (
    <View
      style={styles.field}
      onLayout={({ nativeEvent }) => {
        onPlaced(field, nativeEvent.layout.y);
      }}
    >
      {children}
    </View>
  );
}

/** Label, hint and error around choices. */
function Group({ field, label, hint, children }: FieldProps & { children: ReactNode }) {
  const problem = useProblem(field);
  return (
    <Place field={field}>
      <Text size="sm" weight="medium">
        {label}
      </Text>
      {children}
      {hint ? (
        <Text size="sm" color="inkMuted">
          {hint}
        </Text>
      ) : null}
      <ErrorText>{problem}</ErrorText>
    </Place>
  );
}

export function TextField({ field, ...props }: FieldProps & Omit<InputProps, 'error'>) {
  const problem = useProblem(field);
  return (
    <Place field={field}>
      <Input testID={`field-${field}`} {...props} error={problem} />
    </Place>
  );
}

/** One of several. Few are all in view; many open as a list. `''`: nothing chosen. */
export function SelectField({
  value,
  choices,
  isRequired,
  onValue,
  ...group
}: FieldProps & {
  value: string;
  choices: readonly Choice[];
  isRequired: boolean;
  onValue: (value: string) => void;
}) {
  if (choices.length > MAX_CHIPS) {
    return (
      <Group {...group}>
        <ListChoice
          field={group.field}
          label={group.label}
          value={value}
          choices={choices}
          isRequired={isRequired}
          onValue={onValue}
        />
      </Group>
    );
  }
  return (
    <ChipsField
      {...group}
      chosen={[value]}
      choices={choices}
      onToggle={(next, isOn) => {
        if (isOn) onValue(next);
        else if (!isRequired) onValue('');
      }}
    />
  );
}

function ListChoice({
  field,
  label,
  value,
  choices,
  isRequired,
  onValue,
}: {
  field: Field;
  label: string;
  value: string;
  choices: readonly Choice[];
  isRequired: boolean;
  onValue: (value: string) => void;
}) {
  const t = useTranslations('sell');
  const [isOpen, setIsOpen] = useState(false);
  const shown = choices.find((choice) => choice.value === value)?.label ?? t('notChosen');
  const options = choices.map((choice) => ({ value: choice.value, title: choice.label }));
  return (
    <>
      <Pressable
        testID={`field-${field}`}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${shown}`}
        onPress={() => {
          setIsOpen(true);
        }}
        style={styles.select}
      >
        <Text color={value === '' ? 'inkMuted' : 'ink'} style={styles.selectText}>
          {shown}
        </Text>
        <Icon name="chevron" size={20} color="inkMuted" />
      </Pressable>
      {isOpen && (
        <Sheet
          title={label}
          onClose={() => {
            setIsOpen(false);
          }}
        >
          <Options
            options={isRequired ? options : [{ value: '', title: t('notChosen') }, ...options]}
            selected={value}
            onSelect={(next) => {
              onValue(next);
              setIsOpen(false);
            }}
          />
        </Sheet>
      )}
    </>
  );
}

/** Some of a few. */
export function ChipsField({
  chosen,
  choices,
  onToggle,
  ...group
}: FieldProps & {
  chosen: readonly string[];
  choices: readonly Choice[];
  onToggle: (value: string, isOn: boolean) => void;
}) {
  return (
    <Group {...group}>
      <View style={styles.chips}>
        {choices.map(({ value, label }) => {
          const isOn = chosen.includes(value);
          return (
            <Chip
              key={value}
              testID={`${group.field}-${value}`}
              title={label}
              isSelected={isOn}
              onPress={() => {
                onToggle(value, !isOn);
              }}
            />
          );
        })}
      </View>
    </Group>
  );
}

/** One of a few that are worth a row each. */
export function RadioField<T extends string>({
  value,
  choices,
  onValue,
  ...group
}: FieldProps & {
  value: T | '';
  choices: readonly { value: T; label: string }[];
  onValue: (value: T) => void;
}) {
  return (
    <Group {...group}>
      <Options
        options={choices.map((choice) => ({ value: choice.value, title: choice.label }))}
        selected={value === '' ? null : value}
        onSelect={onValue}
      />
    </Group>
  );
}

export function CheckField({
  label,
  isChecked,
  onChange,
  testID,
}: {
  label: string;
  isChecked: boolean;
  onChange: (isChecked: boolean) => void;
  testID: string;
}) {
  return (
    <Checkbox testID={testID} label={label} isChecked={isChecked} onChange={onChange}>
      {label}
    </Checkbox>
  );
}

const styles = StyleSheet.create({
  field: { gap: space(2) },
  select: {
    minHeight: tapTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    paddingHorizontal: space(3),
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
  },
  selectText: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
});
