import { createMMKV } from 'react-native-mmkv';

/** Fast, but not encrypted: settings and cached answers. Tokens belong in `session.ts`. */
export const storage = createMMKV({ id: 'celis' });
