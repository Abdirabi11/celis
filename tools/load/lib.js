// Shared by the k6 scripts. Settings: BASE_URL, RPS, DURATION (k6 run -e RPS=100 …).
import http from 'k6/http';

export const BASE_URL = __ENV.BASE_URL || 'http://localhost:3100';

/** `ms`: the 95th percentile the endpoint must stay below. */
export const options = (ms) => ({
  scenarios: {
    steady: {
      // Requests start on time even when answers are slow, as with real visitors.
      executor: 'constant-arrival-rate',
      rate: Number(__ENV.RPS || 50),
      timeUnit: '1s',
      duration: __ENV.DURATION || '45s',
      preAllocatedVUs: 50,
      maxVUs: 200,
    },
  },
  thresholds: {
    'http_req_duration{kind:measured}': [`p(95)<${ms}`],
    'http_req_failed{kind:measured}': ['rate<0.001'],
    checks: ['rate>0.999'],
    dropped_iterations: ['count==0'],
  },
  summaryTrendStats: ['med', 'p(90)', 'p(95)', 'p(99)', 'max'],
});

export const MEASURED = { kind: 'measured' };

/** A visitor's address, seen through a proxy (the API needs TRUST_PROXY for it). */
export const visitor = () => ({
  'X-Forwarded-For': `198.18.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`,
});

export const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function getJson(path) {
  const response = http.get(`${BASE_URL}${path}`, { headers: visitor() });
  if (response.status !== 200) throw new Error(`${path}: ${response.status} ${response.body}`);
  return response.json();
}
