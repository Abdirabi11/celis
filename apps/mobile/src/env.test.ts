import { readApiUrl } from './env';

test('accepts an address and removes the slash at the end', () => {
  expect(readApiUrl('http://localhost:3000/', true)).toBe('http://localhost:3000');
  expect(readApiUrl('https://api.example.com', false)).toBe('https://api.example.com');
});

test.each([undefined, '', 'api.example.com', 'https://api.example.com/v1', 'ftp://x'])(
  'refuses %p',
  (value) => {
    expect(() => readApiUrl(value, true)).toThrow('EXPO_PUBLIC_API_URL');
  },
);

test('needs encryption outside development', () => {
  expect(() => readApiUrl('http://api.example.com', false)).toThrow('https://');
});
