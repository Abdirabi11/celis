import { toAppPath } from '../login/email-link';

/** Expo Router asks here before it opens a link from outside the app. */
export const redirectSystemPath = ({ path }: { path: string; initial: boolean }) => toAppPath(path);
