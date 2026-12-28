import { z } from 'zod';

import { ImageSafetyProvider } from './image-safety.provider.js';

import type { ImageSafetyResult } from './image-safety.provider.js';

const score = z.number().min(0).max(1);
const ResponseSchema = z.object({
  score,
  labels: z
    .array(z.object({ name: z.string(), score }))
    .max(100)
    .default([]),
});

/**
 * STUB for a hosted vision API: POSTs the JPEG and expects
 * `{ "score": 0–1, "labels": [{ "name", "score" }] }`. No vendor has been chosen;
 * map the real API (AWS Rekognition, Google SafeSearch, …) to this shape here.
 */
export class HttpImageSafetyProvider extends ImageSafetyProvider {
  readonly name = 'http';

  constructor(private readonly options: { url: string; apiKey: string; timeoutMs: number }) {
    super();
  }

  async classify(image: Buffer): Promise<ImageSafetyResult> {
    const response = await fetch(this.options.url, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.options.apiKey}`, 'content-type': 'image/jpeg' },
      body: new Uint8Array(image),
      signal: AbortSignal.timeout(this.options.timeoutMs),
      redirect: 'error',
    });
    if (!response.ok) throw new Error(`Image safety API answered ${String(response.status)}`);
    return ResponseSchema.parse(await response.json());
  }
}
