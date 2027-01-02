import { median, readFrames, readJsFps, readMemory } from './feed-report';

test('reads the frames, not those of the older count', () => {
  const text = `** Graphics info for pid 4242 [so.celis.app.preview] **

Stats since: 1234567890ns
Total frames rendered: 1200
Janky frames: 24 (2.00%)
Janky frames (legacy): 300 (25.00%)
50th percentile: 7ms
90th percentile: 12ms
95th percentile: 15ms
99th percentile: 29ms
`;
  expect(readFrames(text)).toEqual({ total: 1200, janky: 24, p50: 7, p90: 12, p99: 29 });
  // The app does not run.
  expect(readFrames('No process found')).toMatchObject({ total: null, janky: null });
});

test.each([
  ['        TOTAL   204800   180000    12000', 200],
  ['           TOTAL PSS:   204800            TOTAL RSS:   290000', 200],
  ['No process found for: so.celis.app', null],
])('reads the memory: %s', (text, mb) => {
  expect(readMemory(text)).toBe(mb);
});

test('reads what the app wrote', () => {
  const log = `I ReactNativeJS: [measure] js 60 fps
I ReactNativeJS: something else 12 fps
I ReactNativeJS: [measure] js 48 fps
I ReactNativeJS: [measure] js 59 fps`;
  expect(readJsFps(log)).toEqual([48, 59, 60]);
  expect(median([48, 59, 60])).toBe(59);
  expect(median([])).toBeNull();
});
