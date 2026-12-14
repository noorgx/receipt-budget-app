// Load test against the local stack with the fake extractor (no tokens spent).
//   UPLOADS_PER_MINUTE=100000 docker compose up -d
//   k6 run -e BASE=http://localhost:3000 loadtest/k6.js
// Scenarios:
//   uploads: new receipt photos at a fixed rate; each VU then polls until the worker finished it
//   sync:    budget push + pull, the most frequent call from a phone

import { check, sleep } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { Counter, Trend } from 'k6/metrics';

const BASE = __ENV.BASE || 'http://localhost:3000';
const DEVICES = Number(__ENV.DEVICES || 300);

const endToEnd = new Trend('receipt_end_to_end_ms', true);
const extracted = new Counter('receipts_extracted');
const unexpected = new Counter('unexpected_status');

export const options = {
  setupTimeout: '120s',
  scenarios: {
    uploads: {
      executor: 'constant-arrival-rate',
      rate: Number(__ENV.UPLOAD_RPS || 20),
      timeUnit: '1s',
      duration: __ENV.DURATION || '60s',
      preAllocatedVUs: 100,
      maxVUs: 400,
      exec: 'upload',
    },
    sync: {
      executor: 'constant-arrival-rate',
      rate: Number(__ENV.SYNC_RPS || 100),
      timeUnit: '1s',
      duration: __ENV.DURATION || '60s',
      preAllocatedVUs: 50,
      maxVUs: 200,
      exec: 'syncRound',
    },
  },
  thresholds: {
    'http_req_duration{name:POST /v1/receipts}': ['p(95)<300'],
    'http_req_duration{name:POST /v1/sync}': ['p(95)<150'],
    'http_req_duration{name:GET /v1/sync}': ['p(95)<150'],
    receipt_end_to_end_ms: ['p(95)<5000'],
    unexpected_status: ['count==0'],
  },
};

export function setup() {
  const tokens = [];
  for (let i = 0; i < DEVICES; i++) {
    const res = http.post(`${BASE}/v1/devices`, JSON.stringify({ installationId: uuid(), platform: 'ios' }), {
      headers: { 'content-type': 'application/json' },
    });
    tokens.push(res.json('token'));
  }
  return { tokens };
}

function uuid() {
  const h = '0123456789abcdef';
  let s = '';
  for (let i = 0; i < 32; i++) s += h[Math.floor(Math.random() * 16)];
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-4${s.slice(13, 16)}-a${s.slice(17, 20)}-${s.slice(20, 32)}`;
}

/** ~300 KB of unique bytes: about the size of a resized receipt photo. */
function photo() {
  const bytes = new Uint8Array(300 * 1024);
  for (let i = 0; i < bytes.length; i += 997) bytes[i] = Math.floor(Math.random() * 256);
  const id = exec.scenario.iterationInTest;
  bytes[bytes.length - 4] = (id >> 24) & 255;
  bytes[bytes.length - 3] = (id >> 16) & 255;
  bytes[bytes.length - 2] = (id >> 8) & 255;
  bytes[bytes.length - 1] = id & 255;
  return bytes.buffer;
}

export function upload(data) {
  // Spread uploads over devices so no device passes the free monthly limit (10).
  const token = data.tokens[exec.scenario.iterationInTest % data.tokens.length];
  const auth = { authorization: `Bearer ${token}` };
  const started = Date.now();
  const res = http.post(
    `${BASE}/v1/receipts`,
    { image: http.file(photo(), 'r.jpg', 'image/jpeg') },
    { headers: auth, tags: { name: 'POST /v1/receipts' } },
  );
  if (!check(res, { 'upload 202': (r) => r.status === 202 })) {
    unexpected.add(1, { status: String(res.status) });
    return;
  }
  const id = res.json('id');
  for (let i = 0; i < 60; i++) {
    sleep(0.25);
    const r = http.get(`${BASE}/v1/receipts/${id}`, { headers: auth, tags: { name: 'GET /v1/receipts/:id' } });
    const status = r.json('status');
    if (status === 'done' || status === 'needs_review') {
      endToEnd.add(Date.now() - started);
      extracted.add(1);
      return;
    }
    if (status === 'failed') {
      unexpected.add(1, { status: 'failed' });
      return;
    }
  }
  unexpected.add(1, { status: 'timeout' });
}

export function syncRound(data) {
  const token = data.tokens[(exec.scenario.iterationInTest * 7) % data.tokens.length];
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  const body = JSON.stringify({
    deviceId: uuid(),
    budgets: [{ id: uuid(), category: 'dining', limitMinor: 20000, currency: 'EUR', updatedAt: Date.now(), deleted: false }],
  });
  const push = http.post(`${BASE}/v1/sync`, body, { headers, tags: { name: 'POST /v1/sync' } });
  const pull = http.get(`${BASE}/v1/sync?cursor=0`, { headers, tags: { name: 'GET /v1/sync' } });
  if (push.status !== 200 || pull.status !== 200) unexpected.add(1, { status: `${push.status}/${pull.status}` });
}
