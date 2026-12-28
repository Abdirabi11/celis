import {
  OTP_REQUEST_IP_WINDOWS,
  OTP_REQUEST_WINDOWS,
  OTP_VERIFY_LIMITS,
} from '../../../common/rate-limit/index.js';

import type { RateLimitRule } from '../../../common/rate-limit/index.js';

type Rules = [RateLimitRule, ...RateLimitRule[]];

/** Per device (the §4.4 windows) and per IP; fail closed: messages cost money. */
function requestRules(bucket: string): Rules {
  const [first, ...rest] = OTP_REQUEST_WINDOWS;
  const device = { key: 'device', bucket, failClosed: true } as const;
  return [
    { ...device, ...first },
    ...rest.map((window): RateLimitRule => ({ ...device, ...window })),
    ...OTP_REQUEST_IP_WINDOWS.map((window): RateLimitRule => ({
      key: 'ip',
      bucket: `${bucket}-ip`,
      ...window,
      failClosed: true,
    })),
  ];
}

function verifyRules(bucket: string): Rules {
  return [
    { key: 'device', bucket, ...OTP_VERIFY_LIMITS.device },
    { key: 'ip', bucket: `${bucket}-ip`, ...OTP_VERIFY_LIMITS.ip },
  ];
}

/** Sign-in and linking share counters, so linking is no way around the limits. */
export const OTP_REQUEST_RULES = requestRules('otp-request');
export const OTP_VERIFY_RULES = verifyRules('otp-verify');
export const EMAIL_REQUEST_RULES = requestRules('email-request');
export const EMAIL_VERIFY_RULES = verifyRules('email-verify');
