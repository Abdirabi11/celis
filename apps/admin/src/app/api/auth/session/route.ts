import { NextResponse } from 'next/server';

import { readSeen, readSession, stateOf } from '@/server/session';

import type { NextRequest } from 'next/server';

/** For the sign-in page. Does not count as activity. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await readSession(request.cookies);
  const state = stateOf(session, session && (await readSeen(request.cookies, session)));
  return NextResponse.json(
    { signedIn: state === 'ready' },
    { headers: { 'cache-control': 'no-store' } },
  );
}
