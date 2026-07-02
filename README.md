# AutoScaleDemo

A stateless HTTP service, containerized, running behind an nginx load
balancer, scaled horizontally with Docker Compose — built to show, with
real numbers, what horizontal scaling actually buys you under load.

The service itself is intentionally trivial. The point of this project
is the scaling setup, the load generator, and watching the system
respond to load in real time.

## How it fits together

```
                     ┌────────────┐
   load generator    │            │
  ─────────────────▶ │   nginx    │  :3000
    (ramps rps up,    │ round-robin│
     then down)       └─────┬──────┘
                             │
                 ┌───────────┼───────────┐
                 ▼           ▼           ▼
            ┌─────────┐ ┌─────────┐ ┌─────────┐
            │  app-1  │ │  app-2  │ │  app-3  │   scale with
            │ :3000   │ │ :3000   │ │ :3000   │   --scale app=N
            └─────────┘ └─────────┘ └─────────┘
```

Every instance is identical and stateless — no session affinity, no
local cache that differs between instances, no reason nginx has to
remember who it talked to last.

## Quick start

```bash
git clone git@github.com:NamanBharsakale/AutoScaleDemo.git
cd AutoScaleDemo
npm install
docker compose up -d --build --scale app=3
npm run loadgen -- --url "http://localhost:3000/work?n=50" --rps 30 --duration 20
```

Full setup, scaling commands, load generator flags, and troubleshooting
live in **[setup.md](setup.md)**.

## Project layout

```
autoscaledemo/
├── src/server.ts        stateless service: /, /work, /metrics
├── loadgen/loadgen.ts    ramping load generator, live p50/p95/error output
├── tests/                endpoint tests
├── Dockerfile             multi-stage build
├── docker-compose.yml    app + nginx, scale with --scale app=N
├── nginx.conf            dynamic upstream resolution, so scaling just works
├── setup.md               step-by-step run instructions
└── README.md              this file
```

## The service

- `GET /` — health check
- `GET /work?n=<ms>` — busy-loops for `n` milliseconds, simulating
  CPU-bound work so load testing has something real to push against
- `GET /metrics` — instance id, request count, uptime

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
bug (see [setup.md](setup.md#troubleshooting)) that prevented stopping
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

This repo doesn't include a Kubernetes config — see
[setup.md](setup.md#kubernetes) for why. The Compose setup above is the
primary, fully-working demo.
