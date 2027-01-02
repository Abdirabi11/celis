import { act, screen, waitFor } from '@testing-library/react-native';

import { Text } from '../components/text';
import { saveTokens } from '../lib/session';
import { storage } from '../lib/storage';
import { disk } from '../test/phone-files';
import { renderApp } from '../test/render';
import { connectTo, makeCompressor, makeServer } from '../test/selling';

import { useSellBadge } from './badge';
import { getSellingHost, SellingRunner } from './runner';

const Badge = () => <Text testID="badge">{useSellBadge() ?? 'none'}</Text>;
const badge = (text: string) =>
  waitFor(() => {
    expect(screen.getByTestId('badge')).toHaveTextContent(text);
  });

test('says on the tab what became of a listing that was sent in the background', async () => {
  disk.clear();
  storage.clearAll();
  connectTo('WIFI');
  makeCompressor();
  makeServer();
  await saveTokens({ accessToken: 'a', refreshToken: 'r' });
  await renderApp(
    <>
      <SellingRunner />
      <Badge />
    </>,
    'en',
  );
  await waitFor(() => {
    expect(getSellingHost()).not.toBeNull();
  });
  await badge('none');
  const draft = getSellingHost()?.startNew();
  // Something is missing.
  await act(() => {
    draft?.controller.dispatch({ type: 'publishAsked' });
  });
  await badge('!');
  await act(() => {
    draft?.controller.dispatch({
      type: 'published',
      outcome: { id: 'x', title: 'TV', status: 'active', rejectionReason: null },
    });
  });
  await badge('✓');
});
