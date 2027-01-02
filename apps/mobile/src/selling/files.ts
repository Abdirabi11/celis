import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';

import type { PhotoFile } from '@celis/selling/photos';

/**
 * Photos of drafts. In the documents and not in the cache, which the phone empties when it needs
 * room. Drafts hold only the name: on iPhones, the folder moves with every update of the app.
 */
const folder = () => new Directory(Paths.document, 'selling');
const fileOf = (name: string) => new File(folder(), name);

export const photoFile = ({ name }: PhotoFile): File => fileOf(name ?? 'missing');
export const photoUri = (photo: PhotoFile): string => photoFile(photo).uri;

/** Takes a file over from the cache. Moving costs no time and no room. */
export async function keepFile(uri: string, type: string): Promise<PhotoFile> {
  folder().create({ intermediates: true, idempotent: true });
  const from = new File(uri);
  const { size } = from;
  const name = `${randomUUID()}.${type.split('/')[1] ?? 'jpeg'}`;
  await from.move(fileOf(name));
  return { type, size, name };
}

export function deleteFiles(names: Iterable<string>): void {
  for (const name of names) {
    try {
      const file = fileOf(name);
      if (file.exists) file.delete();
    } catch (error) {
      // The next start tries again.
      console.warn('A photo could not be deleted', error);
    }
  }
}

/** Deletes what no draft has, e.g. after the app was killed between two steps. */
export function deleteOtherFiles(used: ReadonlySet<string>): void {
  const all = folder();
  if (!all.exists) return;
  deleteFiles(all.list().flatMap(({ name }) => (used.has(name) ? [] : [name])));
}
