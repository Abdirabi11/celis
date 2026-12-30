import { currentLocale } from '@/server/locale';
import { loadReview } from '@/server/review';
import { staffGetById } from '@/server/route';

export const GET = staffGetById((api, id, request) =>
  loadReview(api, id, currentLocale(request.cookies)),
);
