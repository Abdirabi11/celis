import { toAppPath } from '../lib/links';

/** Expo Router asks here before it opens a link from outside the app. */
export const redirectSystemPath = ({ path }: { path: string; initial: boolean }) => toAppPath(path);
