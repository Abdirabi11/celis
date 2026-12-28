import { afterEach, describe, expect, it, vi } from 'vitest';

import { HttpImageSafetyProvider } from './http-image-safety.provider.js';
import { NoopImageSafetyProvider } from './image-safety.provider.js';

const provider = new HttpImageSafetyProvider({
  url: 'https://vision.example/check',
  apiKey: 'key',
  timeoutMs: 1000,
});
const answer = (body: unknown, status = 200) =>
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(body, { status }));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('image safety providers', () => {
  it('noop says "not checked", which is not the same as safe', async () => {
    expect(await new NoopImageSafetyProvider().classify()).toEqual({ score: null, labels: [] });
  });

  it('http sends the image with the key and reads score and labels', async () => {
    const fetch = answer({ score: 0.9, labels: [{ name: 'nudity', score: 0.9 }] });
    expect(await provider.classify(Buffer.from('jpg'))).toEqual({
      score: 0.9,
      labels: [{ name: 'nudity', score: 0.9 }],
    });
    expect(fetch).toHaveBeenCalledWith(
      'https://vision.example/check',
      expect.objectContaining({
        method: 'POST',
        headers: { authorization: 'Bearer key', 'content-type': 'image/jpeg' },
      }),
    );
  });

  it('http fails on errors and nonsense, so nothing is published unchecked', async () => {
    answer({}, 500);
    await expect(provider.classify(Buffer.from('jpg'))).rejects.toThrow('500');
    answer({ score: 7 });
    await expect(provider.classify(Buffer.from('jpg'))).rejects.toThrow();
  });
});
