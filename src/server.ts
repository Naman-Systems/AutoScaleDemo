import * as http from 'node:http';
import * as os from 'node:os';

const PORT = Number(process.env.PORT ?? 3000);
const MAX_WORK_MS = 10_000;
const INSTANCE_ID = os.hostname();
const START_TIME = Date.now();

let requestCount = 0;

function busyWaitMs(ms: number): void {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    // spin the CPU on purpose, this is a synthetic load endpoint
  }
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(payload);
}

function handleRoot(res: http.ServerResponse): void {
  sendJson(res, 200, { status: 'ok', message: 'hello from autoscaledemo' });
}

function handleWork(url: URL, res: http.ServerResponse): void {
  const requested = Number(url.searchParams.get('n') ?? '0');
  if (!Number.isFinite(requested) || requested < 0) {
    sendJson(res, 400, { error: 'n must be a non-negative number' });
    return;
  }

  const ms = Math.min(requested, MAX_WORK_MS);
  busyWaitMs(ms);
  sendJson(res, 200, { instanceId: INSTANCE_ID, workedMs: ms });
}

function handleMetrics(res: http.ServerResponse): void {
  sendJson(res, 200, {
    instanceId: INSTANCE_ID,
    requestCount,
    uptimeSeconds: Math.floor((Date.now() - START_TIME) / 1000),
  });
}

const server = http.createServer((req, res) => {
  requestCount += 1;
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'method not allowed' });
    return;
  }

  switch (url.pathname) {
    case '/':
      handleRoot(res);
      break;
    case '/work':
      handleWork(url, res);
      break;
    case '/metrics':
      handleMetrics(res);
      break;
    default:
      sendJson(res, 404, { error: 'not found' });
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`instance ${INSTANCE_ID} listening on port ${PORT}`);
  });
}

export { server };
