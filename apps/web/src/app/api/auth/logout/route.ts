import { NextResponse } from 'next/server';

import { describeError } from '@/server/api';
import { isSameOrigin, userApi } from '@/server/route';
import { clearSession } from '@/server/session';

import type { NextRequest } from 'next/server';

/** Always signs out here, also when the API cannot be reached. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: { code: 'FORBIDDEN' } }, { status: 403 });
  }
  try {
    await (await userApi(request)).request('POST /v1/auth/logout');
  } catch (error) {
    console.error('A session could not be ended in the API', describeError(error));
  }
  const response = new NextResponse(null, { status: 204 });
  clearSession(response.cookies);
  return response;
}
