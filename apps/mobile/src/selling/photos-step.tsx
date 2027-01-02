import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { LISTING_RULES } from '@celis/contracts/listings';
import type { SellPhoto } from '@celis/selling/machine';

import { Button } from '../components/button';
import { Card } from '../components/card';
import { ErrorText } from '../components/heading';
import { Icon } from '../components/icon';
import { IconButton } from '../components/icon-button';
import { Note } from '../components/note';
import { Text } from '../components/text';
import { colors, radii, space } from '../theme';

import { useProblem, useSelling } from './context';
import { PhotoPicture } from './photo-picture';
import { pickPhotos } from './pick';

import type { Picked } from './pick';

const MAX = LISTING_RULES.photosMax;

export function PhotosStep() {
  const t = useTranslations('sell');
  const tMobile = useTranslations('mobile');
  const { draft, state } = useSelling();
  const { photos } = state;
  const problem = useProblem('photos');
  const [picking, setPicking] = useState<'camera' | 'library' | null>(null);
  const [result, setResult] = useState<Picked>('done');
  const pick = (from: 'camera' | 'library') => {
    setPicking(from);
    void pickPhotos(from, draft)
      .then(setResult)
      .finally(() => {
        setPicking(null);
      });
  };
  return (
    <>
      <Text color="inkMuted">{t('photosHint', { max: MAX })}</Text>
      {photos.map((photo, index) => (
        <PhotoRow key={photo.id} photo={photo} index={index} />
      ))}
      {photos.length < MAX && (
        <View style={styles.buttons}>
          <Button
            testID="choose-photos"
            icon="images"
            title={tMobile('choosePhotos')}
            variant={photos.length === 0 ? 'primary' : 'secondary'}
            disabled={picking !== null}
            isLoading={picking === 'library'}
            onPress={() => {
              pick('library');
            }}
          />
          <Button
            testID="take-photo"
            icon="camera"
            title={tMobile('takePhoto')}
            variant="secondary"
            disabled={picking !== null}
            isLoading={picking === 'camera'}
            onPress={() => {
              pick('camera');
            }}
          />
        </View>
      )}
      {result === 'denied' && (
        <Note tone="warning">
          <Text>{tMobile('cameraDenied')}</Text>
          <Button
            variant="secondary"
            title={tMobile('openSettings')}
            onPress={() => void Linking.openSettings()}
          />
        </Note>
      )}
      <ErrorText>{result === 'failed' ? tMobile('photosNotAdded') : undefined}</ErrorText>
      {draft.hasDuplicate && <Text accessibilityLiveRegion="polite">{t('photoTwice')}</Text>}
      <ErrorText>{problem}</ErrorText>
    </>
  );
}

function PhotoRow({ photo, index }: { photo: SellPhoto; index: number }) {
  const t = useTranslations('sell');
  const tMobile = useTranslations('mobile');
  const { draft, state } = useSelling();
  const { controller } = draft;
  const { id, status, progress, error } = photo;
  const number = index + 1;
  const percent = Math.round(progress * 100);
  const moveTo = (to: number) => () => {
    controller.dispatch({ type: 'photoMoved', id, to });
  };
  const canRetry = status === 'failed' && (photo.blob !== null || Boolean(photo.source));
  return (
    <Card testID={`photo-${status}`} style={styles.row}>
      <PhotoPicture photo={photo} label={t('photo', { number })} style={styles.picture} />
      <View style={styles.side}>
        <View style={styles.status}>
          {index === 0 && (
            <Text size="sm" weight="semibold" color="primary">
              {t('cover')}
            </Text>
          )}
          {status === 'ready' && <Icon name="done" size={16} color="success" />}
          {status === 'failed' && <Icon name="warning" size={16} color="danger" />}
          <Text
            size="sm"
            color={status === 'failed' ? 'danger' : 'inkMuted'}
            accessibilityLiveRegion={status === 'failed' ? 'polite' : 'none'}
            style={styles.text}
          >
            {error ? t(`photoErrors.${error}`) : t(`photoStatus.${status}`, { percent })}
          </Text>
        </View>
        {status === 'uploading' && (
          <View
            accessibilityRole="progressbar"
            accessibilityLabel={t('photo', { number })}
            accessibilityValue={{ min: 0, max: 100, now: percent }}
            style={styles.track}
          >
            <View style={[styles.bar, { width: `${String(percent)}%` as `${number}%` }]} />
          </View>
        )}
        <View style={styles.actions}>
          {index > 0 && (
            <IconButton icon="star" label={t('makeCover', { number })} onPress={moveTo(0)} />
          )}
          {index > 0 && (
            <IconButton
              icon="up"
              label={tMobile('moveEarlier', { number })}
              onPress={moveTo(index - 1)}
            />
          )}
          {index < state.photos.length - 1 && (
            <IconButton
              icon="down"
              label={tMobile('moveLater', { number })}
              onPress={moveTo(index + 1)}
            />
          )}
          {canRetry && (
            <IconButton
              icon="refresh"
              label={t('retryPhoto', { number })}
              onPress={() => {
                controller.retryPhoto(id);
              }}
            />
          )}
          <IconButton
            icon="trash"
            label={t('removePhoto', { number })}
            onPress={() => {
              controller.removePhoto(id);
            }}
          />
        </View>
      </View>
    </Card>
  );
}

const PICTURE = 88;
const styles = StyleSheet.create({
  buttons: { gap: space(2) },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(2) },
  picture: { width: PICTURE, height: PICTURE, borderRadius: radii.md },
  side: { flex: 1, gap: space(1) },
  status: { flexDirection: 'row', alignItems: 'center', gap: space(1.5) },
  text: { flexShrink: 1 },
  track: {
    height: 6,
    overflow: 'hidden',
    borderRadius: radii.full,
    backgroundColor: colors.line,
  },
  bar: { height: '100%', backgroundColor: colors.primary },
  actions: { flexDirection: 'row', justifyContent: 'flex-end' },
});
