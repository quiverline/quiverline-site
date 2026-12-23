// Verify the live Quiverline MCP endpoint lists exactly twelve tools.
import { ENDPOINT, TOOLS } from '../src/tools.mjs';
const res = await fetch(ENDPOINT, {
  method: 'POST',
  headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
});
if (!res.ok) { console.error(`endpoint returned HTTP ${res.status}`); process.exit(1); }
const data = await res.json();
const names = (data.result?.tools ?? []).map((t) => t.name);
const missing = TOOLS.filter((t) => !names.includes(t));
console.log(`tools/list: ${names.length} tools — ${names.join(', ')}`);
if (names.length !== TOOLS.length || missing.length) { console.error(`missing: ${missing.join(', ') || 'none'}`); process.exit(1); }
console.log('OK: live endpoint matches the documented catalog.');
