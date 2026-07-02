import * as http from 'node:http';
import * as https from 'node:https';

interface Options {
  url: string;
  rps: number;
  durationSeconds: number;
}

const TICK_MS = 100;
const REQUEST_TIMEOUT_MS = 5000;
const RAMP_UP_FRACTION = 0.3;
const RAMP_DOWN_FRACTION = 0.3;

function parseArgs(argv: string[]): Options {
  const options: Options = {
    url: 'http://localhost:3000/work?n=50',
    rps: 20,
    durationSeconds: 60,
  };

  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (flag === '--url') options.url = value;
    else if (flag === '--rps') options.rps = Number(value);
    else if (flag === '--duration') options.durationSeconds = Number(value);
    else throw new Error(`unknown flag: ${flag}`);
  }

  return options;
}

function targetRpsAt(elapsedMs: number, totalMs: number, peakRps: number): number {
  const rampUpMs = totalMs * RAMP_UP_FRACTION;
  const rampDownStartMs = totalMs * (1 - RAMP_DOWN_FRACTION);

  if (elapsedMs < rampUpMs) {
    return peakRps * (elapsedMs / rampUpMs);
  }
  if (elapsedMs > rampDownStartMs) {
    const intoRampDown = elapsedMs - rampDownStartMs;
    const rampDownMs = totalMs - rampDownStartMs;
    return peakRps * (1 - intoRampDown / rampDownMs);
  }
  return peakRps;
}

function percentile(sortedLatencies: number[], p: number): number {
  if (sortedLatencies.length === 0) return 0;
  const index = Math.min(sortedLatencies.length - 1, Math.floor(p * sortedLatencies.length));
  return sortedLatencies[index];
}

function fireRequest(url: string, onDone: (latencyMs: number, ok: boolean) => void): void {
  const client = url.startsWith('https') ? https : http;
  const start = Date.now();

  const req = client.get(url, { timeout: REQUEST_TIMEOUT_MS }, (res) => {
    res.resume();
    res.on('end', () => {
      const ok = (res.statusCode ?? 0) < 400;
      onDone(Date.now() - start, ok);
    });
  });

  req.on('timeout', () => req.destroy(new Error('request timed out')));
  req.on('error', () => onDone(Date.now() - start, false));
}

function run(options: Options): void {
  const totalMs = options.durationSeconds * 1000;
  const startedAt = Date.now();

  let windowLatencies: number[] = [];
  let windowErrors = 0;
  let windowTotal = 0;
  let carryOverRequests = 0;

  const statsTimer = setInterval(() => {
    const sorted = [...windowLatencies].sort((a, b) => a - b);
    const errorRate = windowTotal === 0 ? 0 : (windowErrors / windowTotal) * 100;
    const elapsedSeconds = Math.round((Date.now() - startedAt) / 1000);

    console.log(
      `t=${elapsedSeconds}s  sent=${windowTotal}  p50=${percentile(sorted, 0.5)}ms  ` +
        `p95=${percentile(sorted, 0.95)}ms  errors=${errorRate.toFixed(1)}%`,
    );

    windowLatencies = [];
    windowErrors = 0;
    windowTotal = 0;
  }, 1000);

  const tickTimer = setInterval(() => {
    const elapsedMs = Date.now() - startedAt;
    if (elapsedMs >= totalMs) {
      clearInterval(tickTimer);
      clearInterval(statsTimer);
      console.log('load test complete');
      setTimeout(() => process.exit(0), 1000);
      return;
    }

    const currentRps = targetRpsAt(elapsedMs, totalMs, options.rps);
    const requestsThisTick = currentRps * (TICK_MS / 1000) + carryOverRequests;
    const wholeRequests = Math.floor(requestsThisTick);
    carryOverRequests = requestsThisTick - wholeRequests;

    for (let i = 0; i < wholeRequests; i++) {
      fireRequest(options.url, (latencyMs, ok) => {
        windowTotal += 1;
        windowLatencies.push(latencyMs);
        if (!ok) windowErrors += 1;
      });
    }
  }, TICK_MS);
}

const options = parseArgs(process.argv.slice(2));
console.log(
  `ramping up to ${options.rps} rps against ${options.url} over ${options.durationSeconds}s`,
);
run(options);
