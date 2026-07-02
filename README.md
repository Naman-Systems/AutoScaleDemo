# AutoScaleDemo

A stateless HTTP service, containerized, running behind an nginx load
balancer, scaled horizontally with Docker Compose. The service itself is
intentionally trivial — the point of this project is the scaling setup,
the load generator, and watching the system respond to load in real
time.

## What's here

- `src/server.ts` — a stateless Node HTTP service with three routes:
  `GET /` (health check), `GET /work?n=<ms>` (busy-loops for `n`
  milliseconds to simulate CPU-bound work), `GET /metrics` (instance id,
  request count, uptime). No per-instance state that would make one
  instance behave differently from another.
- `Dockerfile` — multi-stage build, compiles TypeScript then ships a
  slim runtime image.
- `docker-compose.yml` — runs the service behind an nginx load balancer.
  Scale with `docker compose up -d --scale app=N`; nginx picks up the
  new instances via Docker's DNS without any config changes.
- `nginx.conf` — resolves the `app` service name dynamically (rather
  than once at startup) so it keeps distributing traffic correctly as
  instances are added or removed.
- `loadgen/loadgen.ts` — a load generator that ramps requests up then
  down over a configurable duration and prints live p50/p95 latency and
  error rate.

## Running it

Requires Docker and Node 20+.

```bash
git clone git@github.com:NamanBharsakale/AutoScaleDemo.git
cd AutoScaleDemo
npm install

# start the service behind nginx, scaled to 3 instances
docker compose up -d --build --scale app=3

# in another terminal, fire a load test at it
npm run loadgen -- --url "http://localhost:3000/work?n=50" --rps 30 --duration 20
```

Useful flags for the load generator: `--rps` (peak requests/second),
`--duration` (seconds, ramps up over the first 30%, holds, ramps down
over the last 30%), `--url` (target endpoint).

Scale up or down at any time with:

```bash
docker compose up -d --scale app=<N>
```

Run the test suite with `npm test`.

## Load test: one instance vs three

Same load pattern both times: ramp up to 30 requests/second over 20
seconds, each request doing a 50ms synthetic CPU-bound busy loop
(`GET /work?n=50`).

### One instance

A single instance can only process one `/work` request at a time (the
busy loop blocks the event loop), so at 30 rps against 50ms of work per
request, the instance is asked for far more throughput than it can give.
Latency climbs until requests start timing out:

```
ramping up to 30 rps against http://localhost:3001/work?n=50 over 20s
t=1s  sent=1  p50=111ms  p95=111ms  errors=0.0%
t=2s  sent=7  p50=101ms  p95=104ms  errors=0.0%
t=3s  sent=10  p50=96ms  p95=194ms  errors=0.0%
t=4s  sent=10  p50=391ms  p95=589ms  errors=0.0%
t=5s  sent=10  p50=791ms  p95=988ms  errors=0.0%
t=6s  sent=10  p50=1288ms  p95=1487ms  errors=0.0%
t=7s  sent=10  p50=1886ms  p95=2085ms  errors=0.0%
t=8s  sent=10  p50=2485ms  p95=2683ms  errors=0.0%
t=9s  sent=10  p50=3083ms  p95=3285ms  errors=0.0%
t=10s  sent=11  p50=3684ms  p95=3986ms  errors=0.0%
t=11s  sent=10  p50=4282ms  p95=4581ms  errors=0.0%
t=12s  sent=19  p50=5005ms  p95=5021ms  errors=68.4%
t=13s  sent=30  p50=5004ms  p95=5013ms  errors=100.0%
t=14s  sent=30  p50=5004ms  p95=5007ms  errors=100.0%
t=15s  sent=30  p50=5004ms  p95=5010ms  errors=100.0%
t=16s  sent=30  p50=5005ms  p95=5006ms  errors=100.0%
t=17s  sent=30  p50=5006ms  p95=5008ms  errors=100.0%
t=18s  sent=30  p50=5005ms  p95=5006ms  errors=100.0%
t=19s  sent=30  p50=5005ms  p95=5009ms  errors=100.0%
t=20s  sent=28  p50=5004ms  p95=5005ms  errors=100.0%
load test complete
```

p50 latency goes from ~100ms to over 5 seconds (the load generator's
request timeout), and the error rate hits 100% once the queue backs up
past that timeout.

### Same test, scaled to three instances

Scaled the same stack up with `docker compose up -d --scale app=3` (no
code or config changes, nginx picks up the new instances via DNS
round-robin) and reran the identical load pattern:

```
ramping up to 30 rps against http://localhost:3001/work?n=50 over 20s
t=1s  sent=2  p50=91ms  p95=91ms  errors=0.0%
t=2s  sent=7  p50=79ms  p95=94ms  errors=0.0%
t=3s  sent=12  p50=75ms  p95=175ms  errors=0.0%
t=4s  sent=17  p50=80ms  p95=268ms  errors=0.0%
t=5s  sent=21  p50=80ms  p95=176ms  errors=0.0%
t=6s  sent=28  p50=68ms  p95=267ms  errors=0.0%
t=7s  sent=28  p50=128ms  p95=261ms  errors=0.0%
t=8s  sent=25  p50=159ms  p95=658ms  errors=0.0%
t=9s  sent=27  p50=258ms  p95=760ms  errors=0.0%
t=10s  sent=26  p50=458ms  p95=758ms  errors=0.0%
t=11s  sent=29  p50=555ms  p95=1057ms  errors=0.0%
t=12s  sent=27  p50=652ms  p95=1066ms  errors=0.0%
t=13s  sent=27  p50=950ms  p95=1253ms  errors=0.0%
t=14s  sent=29  p50=1050ms  p95=1250ms  errors=0.0%
t=15s  sent=31  p50=948ms  p95=1347ms  errors=0.0%
t=16s  sent=30  p50=747ms  p95=1146ms  errors=0.0%
t=17s  sent=26  p50=443ms  p95=745ms  errors=0.0%
t=18s  sent=16  p50=238ms  p95=543ms  errors=0.0%
t=19s  sent=7  p50=55ms  p95=137ms  errors=0.0%
t=20s  sent=3  p50=54ms  p95=56ms  errors=0.0%
load test complete
```

Zero errors throughout, and while there's still queuing under sustained
30 rps against roughly 3x50ms=150ms of combined capacity per second
(peak p50 around 1050ms), latency recovers to double digits as the ramp
tails off, instead of pinning at the timeout. Three instances give the
service roughly 3x the throughput headroom of one.

### Manual scale-down

Scaling down is the same command in reverse — `docker compose up -d
--scale app=1` — and Compose stops the extra containers, nginx's
resolver picks up the smaller set on its next DNS refresh, and traffic
drains to the remaining instance. That part wasn't captured live in this
run: the dev machine used for testing hit an unrelated Docker/AppArmor
bug (docker installed via snap, `docker-default` AppArmor profile
blocking the kill signal to `containerd-shim`) that prevented stopping
*any* running container until the Docker daemon was restarted. The
mechanism is identical to scale-up, just in reverse — this is a
dev-environment issue, not a limitation of the compose setup.

## Compose vs. Kubernetes HPA

Docker Compose doesn't auto-scale on its own — every `--scale` above
was a manual command. What Kubernetes' `HorizontalPodAutoscaler` adds on
top of that is a control loop: it watches a metric (CPU utilization
against the pod's resource request, typically) and automatically
adjusts replica count within a min/max range, with a cooldown so it
doesn't thrash on brief spikes. Compose can show you *that* scaling up
helps; HPA is what would make it happen automatically in response to
real traffic.

This repo doesn't include a Kubernetes config — there's no local cluster
(minikube/k3s) set up on the dev machine this was built on, and setting
one up solely to demo an HPA config felt like scope creep for what's
meant to be a small-to-medium portfolio project. The Compose setup above
is the primary, fully-working demo.
