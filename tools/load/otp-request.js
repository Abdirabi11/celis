// Login codes, each for another number and device. ONLY with the console SMS provider:
// with a real one, every request is a paid message to somebody's phone.
//   k6 run tools/load/otp-request.js
import { check } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';

import { BASE_URL, MEASURED, options as steady, visitor } from './lib.js';

export const options = steady(200);

export function setup() {
  if (!/^http:\/\/(localhost|127\.0\.0\.1|host\.docker\.internal)(:|$)/.test(BASE_URL)) {
    exec.test.abort('otp-request.js runs against a local API only');
  }
  // Another range each time, so that a second run does not meet the limits of the first.
  return Math.floor(Math.random() * 900) * 10000;
}

const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () =>
    Math.floor(Math.random() * 16).toString(16),
  );

export default function (start) {
  const number = String(start + exec.scenario.iterationInTest).padStart(7, '0');
  const response = http.post(
    `${BASE_URL}/v1/auth/otp/request`,
    JSON.stringify({ phone: `+25261${number}`, locale: 'so', channel: 'sms' }),
    {
      headers: { ...visitor(), 'Content-Type': 'application/json', 'X-Device-Id': uuid() },
      tags: { ...MEASURED, name: 'POST /v1/auth/otp/request' },
    },
  );
  check(response, { accepted: (r) => r.status === 202 });
}
