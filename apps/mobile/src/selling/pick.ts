import {
  getPendingResultAsync,
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
} from 'expo-image-picker';

import { LISTING_RULES } from '@celis/contracts/listings';

import { storage } from '../lib/storage';

import { keepFile } from './files';

import type { OpenDraft, SellingHost } from './host';
import type { ImagePickerAsset, ImagePickerOptions } from 'expo-image-picker';

/** The draft that photos are being chosen for. */
const PICKING = 'picking-for';
const OPTIONS: ImagePickerOptions = {
  mediaTypes: ['images'],
  // As it is: it is made smaller once, by us.
  quality: 1,
  exif: false,
};

export type Picked = 'done' | 'denied' | 'failed';

const roomIn = ({ controller }: OpenDraft) =>
  LISTING_RULES.photosMax - controller.getState().photos.length;

async function add(draft: OpenDraft, assets: readonly ImagePickerAsset[]): Promise<Picked> {
  let result: Picked = 'done';
  // Older iPhones let people choose more than we asked for.
  for (const { uri, mimeType } of assets.slice(0, roomIn(draft))) {
    try {
      draft.controller.addPhotos([await keepFile(uri, mimeType ?? 'image/jpeg')]);
    } catch (error) {
      console.warn('A photo could not be kept', error);
      result = 'failed';
    }
  }
  draft.controller.flush();
  return result;
}

export async function pickPhotos(from: 'camera' | 'library', draft: OpenDraft): Promise<Picked> {
  if (from === 'camera' && !(await requestCameraPermissionsAsync()).granted) return 'denied';
  storage.set(PICKING, draft.key);
  draft.controller.flush();
  try {
    const { assets } =
      from === 'camera'
        ? await launchCameraAsync(OPTIONS)
        : // The phone's own picker: it shows all photos without a permission.
          await launchImageLibraryAsync({
            ...OPTIONS,
            allowsMultipleSelection: true,
            orderedSelection: true,
            selectionLimit: roomIn(draft),
          });
    return await add(draft, assets ?? []);
  } catch (error) {
    console.warn('The photo picker has failed', error);
    return 'failed';
  } finally {
    storage.remove(PICKING);
  }
}

/** Android may close the app behind the camera. The photo is then waiting at the next start. */
export async function takePendingPhotos(host: SellingHost): Promise<void> {
  const key = storage.getString(PICKING);
  if (key === undefined) return;
  storage.remove(PICKING);
  const result = await getPendingResultAsync().catch(() => null);
  if (!result || !('assets' in result) || !result.assets) return;
  const draft = host.reopenByKey(key);
  if (draft) await add(draft, result.assets);
}
