# Load tests

[k6](https://k6.io) scripts: 50 requests a second for 45 seconds each. They fail when the 95th percentile
is above the target. Results so far: [docs/perf/api-baseline.md](../../docs/perf/api-baseline.md).

| Script              | Endpoint                    | Target (p95)                      |
| ------------------- | --------------------------- | --------------------------------- |
| `search.js`         | `GET /v1/listings`          | 150 ms                            |
| `listing-detail.js` | `GET /v1/listings/{id}`     | 80 ms                             |
| `otp-request.js`    | `POST /v1/auth/otp/request` | 200 ms (our own, not in the plan) |

```sh
pnpm infra:up
pnpm --filter @celis/api load:env      # terminal 1: API with 20,000 listings on port 3100
k6 run tools/load/search.js            # terminal 2
```

`load:env` never touches your data: it makes its own database, search index and Redis database, and
removes them on Ctrl+C. `--explain` writes the plan of every query to the Postgres log (slower: not for
measuring).

Without k6 installed, use its Docker image:

```sh
docker run --rm -v "$PWD/tools/load:/load:ro" -e BASE_URL=http://host.docker.internal:3100 \
  grafana/k6 run /load/search.js
```

Settings: `-e BASE_URL=…`, `-e RPS=100`, `-e DURATION=2m`. Close other programs first: a computer that is
swapping memory gives results that say nothing about the API.
