import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import type { AttributeSchema } from '@celis/contracts';
import { containsContactInfo } from '@celis/contracts/contact-info';
import { LISTING_CONDITIONS, LISTING_RULES } from '@celis/contracts/listings';
import type { SellCategory } from '@celis/selling/catalog';

import { ErrorText } from '../components/heading';
import { categoryIcon, Icon } from '../components/icon';
import { Note } from '../components/note';
import { Text } from '../components/text';
import { colors, logical, radii, space, tapTarget } from '../theme';

import { useChange, useProblem, useSelling } from './context';
import { CheckField, ChipsField, RadioField, SelectField, TextField } from './fields';

function Warning({ children }: { children: string }) {
  return (
    <Note tone="warning">
      <Text size="sm">{children}</Text>
    </Note>
  );
}

/** Pictures first (blueprint §1.5): one tap for the kind of thing, one for what it is. */
export function CategoryStep({
  openId,
  onOpen,
  onChosen,
}: {
  /** The group whose categories are shown. The flow knows it, because "back" closes it. */
  openId: string | null;
  onOpen: (id: string | null) => void;
  onChosen: () => void;
}) {
  const t = useTranslations('sell');
  const { draft, state, catalog } = useSelling();
  const problem = useProblem('category');
  const chosen = catalog.pathTo(state.form.categoryId);
  const open = openId === null ? undefined : catalog.pathTo(openId).at(-1);
  const choose = (category: SellCategory) => {
    if (category.children.length > 0) {
      onOpen(category.id);
      return;
    }
    draft.controller.dispatch({ type: 'categoryChosen', id: category.id });
    onChosen();
  };
  return (
    <>
      {state.mode === 'edit' && <Warning>{t('categoryWarning')}</Warning>}
      <Text color="inkMuted">
        {chosen.length === 0
          ? t('chooseCategory')
          : t('chosenCategory', { name: chosen.map(({ name }) => name).join(' › ') })}
      </Text>
      {open && (
        <Pressable
          testID="all-categories"
          accessibilityRole="button"
          onPress={() => {
            onOpen(catalog.pathTo(open.id).at(-2)?.id ?? null);
          }}
          style={styles.up}
        >
          <View style={logical.mirrored()}>
            <Icon name="back" size={20} color="primary" />
          </View>
          <Text color="primary" weight="medium">
            {t('allCategories')}
          </Text>
        </Pressable>
      )}
      <View style={styles.categories}>
        {(open?.children ?? catalog.categories).map((category) => {
          const isChosen = chosen.some(({ id }) => id === category.id);
          return (
            <Pressable
              key={category.id}
              testID={`category-${category.icon ?? 'tag'}`}
              accessibilityRole="button"
              accessibilityLabel={category.name}
              accessibilityState={{ selected: isChosen }}
              onPress={() => {
                choose(category);
              }}
              style={[styles.category, open && styles.wide, isChosen && styles.chosen]}
            >
              <Icon name={categoryIcon(category.icon)} size={28} color="primary" />
              <Text weight="medium" style={open ? styles.wideText : styles.centered}>
                {category.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <ErrorText>{problem}</ErrorText>
    </>
  );
}

export function DetailsStep() {
  const t = useTranslations('sell');
  const { state, catalog } = useSelling();
  const change = useChange();
  const { form } = state;
  const { titleMin, titleMax, descriptionMin, descriptionMax } = LISTING_RULES;
  return (
    <>
      <TextField
        field="title"
        label={t('titleLabel')}
        hint={t('titleHint', { min: titleMin, max: titleMax })}
        value={form.title}
        maxLength={titleMax * 2}
        onChangeText={(title) => {
          change({ title });
        }}
      />
      {catalog.category(form.categoryId)?.attributes.map((attribute) => (
        <AttributeField key={attribute.key} attribute={attribute} />
      ))}
      <TextField
        field="description"
        label={t('description')}
        hint={t('descriptionHint', { min: descriptionMin })}
        value={form.description}
        multiline
        textAlignVertical="top"
        style={styles.textArea}
        maxLength={descriptionMax}
        onChangeText={(description) => {
          change({ description });
        }}
      />
      {containsContactInfo(form.description) && <Warning>{t('contactRemoved')}</Warning>}
    </>
  );
}

const KEYBOARDS = { int: 'number-pad', decimal: 'decimal-pad', text: 'default' } as const;

/** One field of the category, drawn from its schema. */
function AttributeField({ attribute }: { attribute: AttributeSchema }) {
  const t = useTranslations('sell');
  const { draft, state } = useSelling();
  const { key, type, unit, required } = attribute;
  const field = `attributes.${key}` as const;
  const value = state.form.attributes[key];
  const label = [attribute.label, unit && `(${unit})`, !required && t('optional')]
    .filter(Boolean)
    .join(' ');
  const set = (next: string | string[] | boolean | undefined) => {
    draft.controller.dispatch({ type: 'attributeChanged', key, value: next });
  };
  switch (type) {
    case 'enum':
      return (
        <SelectField
          field={field}
          label={label}
          value={typeof value === 'string' ? value : ''}
          choices={attribute.options}
          isRequired={required}
          onValue={(next) => {
            set(next === '' ? undefined : next);
          }}
        />
      );
    case 'multi_enum': {
      const chosen = Array.isArray(value) ? value : [];
      return (
        <ChipsField
          field={field}
          label={label}
          chosen={chosen}
          choices={attribute.options}
          onToggle={(option, isOn) => {
            set(isOn ? [...chosen, option] : chosen.filter((one) => one !== option));
          }}
        />
      );
    }
    case 'bool':
      return (
        <SelectField
          field={field}
          label={label}
          value={typeof value === 'boolean' ? String(value) : ''}
          choices={[
            { value: 'true', label: t('yes') },
            { value: 'false', label: t('no') },
          ]}
          isRequired={required}
          onValue={(next) => {
            set(next === '' ? undefined : next === 'true');
          }}
        />
      );
    case 'int':
    case 'decimal':
    case 'text':
      return (
        <TextField
          field={field}
          label={label}
          value={typeof value === 'string' ? value : ''}
          keyboardType={KEYBOARDS[type]}
          onChangeText={set}
        />
      );
  }
}

export function PriceStep() {
  const t = useTranslations('sell');
  const conditions = useTranslations('conditions');
  const { form } = useSelling().state;
  const change = useChange();
  return (
    <>
      {!form.isFree && (
        <TextField
          field="price"
          label={t('price')}
          value={form.price}
          prefix="$"
          isLatin
          keyboardType="decimal-pad"
          autoComplete="off"
          onChangeText={(price) => {
            change({ price });
          }}
        />
      )}
      <View>
        <CheckField
          testID="free"
          label={t('free')}
          isChecked={form.isFree}
          onChange={(isFree) => {
            change({ isFree });
          }}
        />
        {!form.isFree && (
          <CheckField
            testID="negotiable"
            label={t('negotiable')}
            isChecked={form.isNegotiable}
            onChange={(isNegotiable) => {
              change({ isNegotiable });
            }}
          />
        )}
      </View>
      <RadioField
        field="condition"
        label={t('condition')}
        value={form.condition}
        choices={LISTING_CONDITIONS.map((value) => ({ value, label: conditions(value) }))}
        onValue={(condition) => {
          change({ condition });
        }}
      />
    </>
  );
}

export function LocationStep() {
  const t = useTranslations('sell');
  const { state, catalog } = useSelling();
  const { form } = state;
  const change = useChange();
  const districts = catalog.cities.find(({ id }) => id === form.cityId)?.districts ?? [];
  const toChoice = ({ id, name }: { id: string; name: string }) => ({ value: id, label: name });
  return (
    <>
      <SelectField
        field="city"
        label={t('city')}
        value={form.cityId}
        choices={catalog.cities.map(toChoice)}
        isRequired
        onValue={(cityId) => {
          change({ cityId, districtId: '' });
        }}
      />
      {districts.length > 0 && (
        <SelectField
          field="district"
          label={`${t('district')} ${t('optional')}`}
          value={form.districtId}
          choices={districts.map(toChoice)}
          isRequired={false}
          onValue={(districtId) => {
            change({ districtId });
          }}
        />
      )}
      <CheckField
        testID="show-landmark"
        label={t('showLandmark')}
        isChecked={form.showsLandmark}
        onChange={(showsLandmark) => {
          change({ showsLandmark });
        }}
      />
      {form.showsLandmark && (
        <TextField
          field="landmark"
          label={t('landmark')}
          hint={t('landmarkHint')}
          value={form.landmark}
          maxLength={LISTING_RULES.landmarkMax}
          onChangeText={(landmark) => {
            change({ landmark });
          }}
        />
      )}
    </>
  );
}

export function ContactStep() {
  const t = useTranslations('sell');
  const { form } = useSelling().state;
  const change = useChange();
  return (
    <ChipsField
      field="contact"
      label={t('contactText')}
      hint={t('contactHint')}
      chosen={(['call', 'whatsapp'] as const).filter((way) => form[way])}
      choices={[
        { value: 'call', label: t('call') },
        { value: 'whatsapp', label: t('whatsapp') },
      ]}
      onToggle={(way, isOn) => {
        change(way === 'call' ? { call: isOn } : { whatsapp: isOn });
      }}
    />
  );
}

const styles = StyleSheet.create({
  up: { minHeight: tapTarget, flexDirection: 'row', alignItems: 'center', gap: space(2) },
  categories: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  category: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: 96,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(2),
    padding: space(3),
    borderWidth: 2,
    borderColor: colors.line,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
  },
  wide: { flexBasis: '100%', minHeight: 56, flexDirection: 'row', justifyContent: 'flex-start' },
  wideText: { flex: 1 },
  chosen: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  centered: { textAlign: 'center' },
  textArea: { minHeight: 120 },
});
