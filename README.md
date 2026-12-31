# AutoScaleDemo

![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Docker Compose](https://img.shields.io/badge/Docker%20Compose-Scaled-2496ED?logo=docker&logoColor=white)
![Nginx](https://img.shields.io/badge/Nginx-Load%20Balancer-009639?logo=nginx&logoColor=white)

> A stateless HTTP service, containerized behind an Nginx load balancer and scaled horizontally with Docker Compose — built to demonstrate, with **real numbers**, what horizontal scaling actually buys you under load.

The service itself is intentionally trivial. The point of this project is the scaling setup, the custom load generator, and watching the system respond to traffic in real time.

---

## Table of Contents

- [Architecture](#architecture)
- [Quick Start](#quick-start)
- [The Service](#the-service)
- [Benchmark: 1 Instance vs 3 Instances](#benchmark-1-instance-vs-3-instances)
  - [Summary Comparison](#summary-comparison)
  - [Raw Load Test Output](#raw-load-test-output)
  - [Manual Scale-Down](#manual-scale-down)
- [Docker Compose vs. Kubernetes HPA](#docker-compose-vs-kubernetes-hpa)
- [Project Layout](#project-layout)

---

## Architecture

```text
                     ┌────────────┐
   load generator    │            │
  ─────────────────▶ │   nginx    │  :3000
    (ramps rps up,   │ round-robin│
     then down)      └─────┬──────┘
                           │
               ┌───────────┼───────────┐
               ▼           ▼           ▼
          ┌─────────┐ ┌─────────┐ ┌─────────┐
          │  app-1  │ │  app-2  │ │  app-3  │   scale with
          │ :3000   │ │ :3000   │ │ :3000   │   --scale app=N
          └─────────┘ └─────────┘ └─────────┘
```

Every instance is identical and **stateless** — no session affinity, no divergent local cache, and no reason for Nginx to remember which instance it talked to last. Dynamic DNS resolution in `nginx.conf` lets you scale up or down with zero config edits.

---

## Quick Start

```bash
git clone git@github.com:NamanBharsakale/AutoScaleDemo.git
cd AutoScaleDemo
npm install

# Start 3 replicas behind Nginx
docker compose up -d --build --scale app=3

# Run the ramping load generator
npm run loadgen -- --url "http://localhost:3000/work?n=50" --rps 30 --duration 20
```

> Full setup, scaling commands, load generator flags, and troubleshooting live in **[setup.md](setup.md)**.

---

## The Service

| Endpoint | Description |
| :--- | :--- |
| `GET /` | Health check |
| `GET /work?n=<ms>` | Busy-loops for `n` ms, simulating CPU-bound work so load testing has real contention to push against |
| `GET /metrics` | Returns instance ID, total request count, and uptime |

---

## Benchmark: 1 Instance vs 3 Instances

Both tests ran the exact same workload: ramp up to **30 RPS over 20 seconds**, with each request performing a **50ms synthetic CPU-bound busy loop** (`GET /work?n=50`).

### Summary Comparison

| Metric | 1 Instance | 3 Instances (`--scale app=3`) |
| :--- | :--- | :--- |
| **Peak p50 Latency** | `5006ms` *(hits client timeout)* | `1050ms` |
| **Peak p95 Latency** | `5021ms` *(hits client timeout)* | `1347ms` |
| **Peak Error Rate** | `100.0%` *(from t=13s onward)* | `0.0%` |
| **Recovery on Ramp-Down** | None — pinned at timeout | Recovers to `54ms` p50 |

> **Why it happens:** A single instance can only process one `/work` request at a time because the busy loop blocks the Node.js event loop. At 30 RPS against 50ms of work per request, the queue backs up past the 5s timeout. Scaling to 3 instances roughly triples throughput headroom with zero code changes — Nginx discovers the new containers via DNS round-robin.

### Raw Load Test Output

<details>
<summary><b>1 Instance — saturates and hits 100% errors</b></summary>

```text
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

</details>

<details>
<summary><b>3 Instances — 0% errors and clean recovery</b></summary>

```text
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

</details>

### Manual Scale-Down

Scaling down uses the same command in reverse:

```bash
docker compose up -d --scale app=1
```

Compose stops the extra containers, Nginx's resolver picks up the smaller upstream set on its next DNS refresh, and traffic drains to the remaining instance.

> *Note:* Live scale-down output wasn't captured during testing due to an unrelated Docker/AppArmor bug on the dev machine (see [setup.md](setup.md#troubleshooting)) that blocked stopping any container until the daemon restarted. The mechanism is identical to scale-up in reverse.

---

## Docker Compose vs. Kubernetes HPA

Docker Compose doesn't auto-scale on its own — every `--scale` above is manual. A Kubernetes `HorizontalPodAutoscaler` (HPA) adds an automated control loop on top:

- Watches a target metric (typically CPU utilization against the pod's resource request).
- Automatically adjusts replica counts within a configured `min`/`max` range.
- Applies cooldown windows to avoid thrashing on brief traffic spikes.

Compose demonstrates **that** horizontal scaling relieves load; HPA is what makes it happen **automatically** in production. *(See [setup.md](setup.md#kubernetes) for why Kubernetes manifests aren't included here.)*

---

## Project Layout

```text
autoscaledemo/
├── src/server.ts        # Stateless HTTP service: /, /work, /metrics
├── loadgen/loadgen.ts   # Ramping load generator with live p50/p95/error output
├── tests/               # Endpoint tests
├── Dockerfile           # Multi-stage container build
├── docker-compose.yml   # App + Nginx stack (scale with --scale app=N)
├── nginx.conf           # Dynamic DNS upstream resolution
├── setup.md             # Step-by-step run instructions & troubleshooting
└── README.md            # This file
```