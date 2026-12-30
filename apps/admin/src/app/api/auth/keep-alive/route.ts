import { NextResponse } from 'next/server';
import { z } from 'zod';

import { post } from '@/server/route';

/** Somebody reads or types without loading pages. The proxy notes the activity of every request. */
export const POST = post(z.strictObject({}), () =>
  Promise.resolve(new NextResponse(null, { status: 204 })),
);
