export interface ReviewHours {
  targetSec: number;
  opensAtHour: number;
  closesAtHour: number;
}

/** Whether somebody looks at listings now. Somalia is UTC+3 all year. */
export function isReviewOpen({ opensAtHour, closesAtHour }: ReviewHours, now = new Date()) {
  const hour = (now.getUTCHours() + 3) % 24;
  return hour >= opensAtHour && hour < closesAtHour;
}
