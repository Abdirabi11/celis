import { Image } from 'expo-image';

import type { SellPhoto } from '@celis/selling/machine';

import { colors } from '../theme';

import { photoUri } from './files';

import type { ImageStyle, StyleProp } from 'react-native';

/** From the phone as long as it is there: that costs no data. */
function addressOf({ blob, source, url }: SellPhoto): string | null {
  const file = blob ?? source;
  return file ? photoUri(file) : url;
}

export function PhotoPicture({
  photo,
  label = '',
  style,
}: {
  photo: SellPhoto;
  label?: string;
  style: StyleProp<ImageStyle>;
}) {
  return (
    <Image
      source={addressOf(photo)}
      contentFit="cover"
      // Shown small: nobody should wait for a picture of 12 megapixels.
      allowDownscaling
      cachePolicy="memory-disk"
      accessible={label !== ''}
      accessibilityLabel={label}
      style={[{ backgroundColor: colors.line }, style]}
    />
  );
}
