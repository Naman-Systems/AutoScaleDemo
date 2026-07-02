# Setup

Everything you need to run this project locally, step by step.

## Prerequisites

- Docker + Docker Compose v2
- Node.js 20 or newer
- git

## Clone and install

```bash
git clone git@github.com:NamanBharsakale/AutoScaleDemo.git
cd AutoScaleDemo
npm install
```

## Run the service on its own (no Docker)

Handy for quick edits without waiting on a rebuild.

```bash
npm run dev
curl localhost:3000/
curl "localhost:3000/work?n=200"
curl localhost:3000/metrics
```

## Run it behind nginx with Docker Compose

This is the real demo setup — the service running as multiple identical
containers behind an nginx load balancer.

```bash
docker compose up -d --build --scale app=3
curl localhost:3000/metrics   # instance id changes across repeated calls
```

## Scale up or down

```bash
docker compose up -d --scale app=<N>
```

Compose recreates the container set to match `N`; nginx picks up the new
instances on its next DNS resolution (every 5 seconds) with no restart
needed on the nginx side.

## Run the load generator

```bash
npm run loadgen -- --url "http://localhost:3000/work?n=50" --rps 30 --duration 20
```

| Flag | Meaning | Default |
|------|---------|---------|
| `--url` | target endpoint to hit | `http://localhost:3000/work?n=50` |
| `--rps` | peak requests per second | `20` |
| `--duration` | total run time in seconds | `60` |

The run ramps up over the first 30% of the duration, holds at peak for
the middle 40%, then ramps back down over the last 30% — so a single run
shows both scale-up and scale-down conditions. It prints p50/p95 latency
and error rate once per second.

## Run the tests

```bash
npm test
```

## Shutting down

```bash
docker compose down
```

## Troubleshooting

**`docker stop` / `docker compose down` fails with "permission denied"**

This shows up on some Ubuntu machines running Docker installed via snap:
an AppArmor profile (`docker-default`) ends up blocking the kill signal
from reaching `containerd-shim`, so the daemon can't stop *any* running
container until it's restarted:

```bash
sudo snap restart docker
```

This is an environment issue with that specific Docker install, not
something caused by this project's containers or Compose file.

## Kubernetes

There's no Kubernetes config in this repo. The HPA stretch goal from the
project plan was skipped because there's no local cluster (minikube/k3s)
already set up on the machine this was built on, and standing one up
solely to demo an HPA config felt like more infrastructure than the
project needed. See the README for what HPA would add on top of what's
here.
