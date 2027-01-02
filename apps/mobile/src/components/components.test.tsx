import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { renderApp, setDirection } from '../test/render';
import { logical } from '../theme';

import { Button } from './button';
import { Card } from './card';
import { Input } from './input';
import { cardSize, ListingCard } from './listing-card';
import { Screen } from './screen';
import { Skeleton } from './skeleton';
import { Text } from './text';

/** Every style name in the rendered tree. */
function styleNames(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(styleNames);
  if (typeof node !== 'object' || node === null) return [];
  const { props, children } = node as { props?: { style?: unknown }; children?: unknown };
  return [
    ...Object.keys(StyleSheet.flatten(props?.style as object) ?? {}),
    ...styleNames(children),
  ];
}

test('a button is announced and large enough', async () => {
  const onPress = jest.fn();
  await renderApp(<Button title="Dir" onPress={onPress} />);
  const button = screen.getByRole('button', { name: 'Dir' });
  expect(button).toHaveStyle({ minHeight: 44 });
  await fireEvent.press(button);
  expect(onPress).toHaveBeenCalledTimes(1);
});

test('a busy button ignores taps', async () => {
  const onPress = jest.fn();
  await renderApp(<Button title="Dir" isLoading onPress={onPress} />);
  const button = screen.getByRole('button', { name: 'Dir' });
  expect(button).toBeBusy();
  expect(button).toBeDisabled();
  await fireEvent.press(button);
  expect(onPress).not.toHaveBeenCalled();
});

test('an input has its label, and the error takes the place of the hint', async () => {
  const onChangeText = jest.fn();
  await renderApp(
    <Input label="Magaca" hint="Tusaale Cali" error="Waa khasab" onChangeText={onChangeText} />,
  );
  await fireEvent.changeText(screen.getByLabelText('Magaca'), 'Cali');
  expect(onChangeText).toHaveBeenCalledWith('Cali');
  expect(screen.getByText('Waa khasab')).toBeOnTheScreen();
  expect(screen.queryByText('Tusaale Cali')).toBeNull();
});

describe('in Arabic', () => {
  beforeEach(() => {
    setDirection('rtl');
  });

  test('no component has a style for the left or right side', async () => {
    const view = await renderApp(
      <Screen>
        <Card>
          <Text>مرحبا</Text>
          <Input label="الاسم" hint="مثال" />
          <Button title="إرسال" isLoading />
          <Skeleton height={20} />
        </Card>
        <ListingCard
          size={cardSize(160, 1)}
          isLowData
          listing={{
            id: '1',
            title: 'هاتف',
            priceMinor: 125_000,
            currency: 'USD',
            city: 'مقديشو',
            district: null,
            image: null,
            blurhash: null,
            publishedAt: '2027-01-01T00:00:00Z',
          }}
        />
      </Screen>,
      'ar',
    );
    const names = styleNames(view.toJSON());
    expect(names).toContain('textAlign');
    expect(names.filter((name) => /left|right/i.test(name))).toEqual([]);
  });

  test('text and inputs begin at the start; numbers stay from left to right', async () => {
    await renderApp(
      <>
        <Text>مرحبا</Text>
        <Input label="الهاتف" isLatin />
      </>,
      'ar',
    );
    expect(screen.getByText('مرحبا')).toHaveStyle({ textAlign: 'start' });
    expect(screen.getByLabelText('الهاتف')).toHaveStyle({
      textAlign: 'start',
      writingDirection: 'ltr',
    });
  });

  test('pictures that point somewhere are mirrored', () => {
    expect(logical.mirrored()).toEqual({ transform: [{ scaleX: -1 }] });
    setDirection('ltr');
    expect(logical.mirrored()).toEqual({});
  });
});

test('the logical helpers only name start and end', () => {
  expect(logical.padding({ start: 8 })).toEqual({ paddingStart: 8, paddingEnd: 0 });
  expect(logical.margin({ end: 4 })).toEqual({ marginStart: 0, marginEnd: 4 });
  expect(logical.rounded('end', 6)).toEqual({
    borderTopEndRadius: 6,
    borderBottomEndRadius: 6,
  });
});
