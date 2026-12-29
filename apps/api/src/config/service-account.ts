import { createPrivateKey } from 'node:crypto';

import { z } from 'zod';

import type { KeyObject } from 'node:crypto';

export interface ServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: KeyObject;
}

/** The fields we use of a Google service account key. Its `token_uri` is ignored on purpose. */
const KeyFileSchema = z.object({
  project_id: z.string().regex(/^[a-z0-9:.-]{4,}$/),
  client_email: z.email(),
  private_key: z.string(),
});

/** Reads the JSON key, base64-encoded or as it is. Errors never quote the value. */
export function parseServiceAccount(value: string): ServiceAccount {
  const text = value.trimStart().startsWith('{')
    ? value
    : Buffer.from(value, 'base64').toString('utf8');
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('must be the JSON key file of a service account, in base64');
  }
  const key = KeyFileSchema.safeParse(json);
  if (!key.success) {
    const fields = key.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`missing or invalid: ${fields || 'everything'}`);
  }
  let privateKey: KeyObject;
  try {
    privateKey = createPrivateKey(key.data.private_key);
  } catch {
    throw new Error('private_key is not a usable key');
  }
  if (privateKey.asymmetricKeyType !== 'rsa') throw new Error('private_key must be an RSA key');
  return { projectId: key.data.project_id, clientEmail: key.data.client_email, privateKey };
}
