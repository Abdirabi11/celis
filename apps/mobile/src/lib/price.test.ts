import { formatPrice } from './price';

test.each([
  [5, '$0.05'],
  [1250, '$12.50'],
  [9500, '$95'],
  [125_000, '$1,250'],
  [123_456_789, '$1,234,567.89'],
])('%i cents', (amount, text) => {
  expect(formatPrice(amount)).toBe(text);
});
