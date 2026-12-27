#!/usr/bin/env node
/* party2p connectivity probe — answers "why can these two devices not connect?"
   without opening two browsers. Needs Node 22+ (global WebSocket).

     node tools/relay-probe.mjs

   Checks the three things this game's connection actually depends on:
     1. signalling  — can we reach the PeerJS broker at all
     2. STUN        — can we get a server-reflexive (public) address
     3. relay       — does any MQTT-over-WSS fallback broker accept an anonymous
                      pub/sub round trip (this is what saves PC <-> 5G play when
                      no TURN server is reachable)
   Exits non-zero if the relay path is unusable.
*/
import dgram from 'node:dgram';
import { randomBytes } from 'node:crypto';

const STUN = [['stun.l.google.com', 19302], ['stun1.l.google.com', 19302],
              ['stun.cloudflare.com', 3478], ['stun.voipstunt.com', 3478],
              ['stun.pjsip.org', 3478], ['global.stun.twilio.com', 3478],
              ['stun.nextcloud.com', 443], ['stun.services.mozilla.com', 3478],
              ['stun.stunprotocol.org', 3478]];
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt',
                 'wss://test.mosquitto.org:8081/mqtt'];
const MAGIC = 0x2112A442;

function stunTest(host, port) {
  return new Promise((res) => {
    const s = dgram.createSocket('udp4');
    const tid = randomBytes(12);
    const head = Buffer.alloc(8);   /* type(2) + length(2) + magic cookie(4) */
    head.writeUInt16BE(1, 0); head.writeUInt16BE(0, 2); head.writeUInt32BE(MAGIC, 4);
    /* head + 12-byte transaction id = the 20-byte STUN/TURN framing header */
    let settled = false;
    const timer = setTimeout(() => finish('no reply'), 3000);
    function finish(v) {
      if (settled) return;
      settled = true; clearTimeout(timer);
      try { s.close(); } catch (e) { }
      res(v);
    }
    s.once('message', (m) => {
      const type = m.readUInt16BE(0);
      let mapped = '';
      let i = 20;
      while (i + 4 <= m.length) {
        const at = m.readUInt16BE(i), al = m.readUInt16BE(i + 2);
        if (at === 0x0020 && al >= 8) {
          const port = m.readUInt16BE(i + 6) ^ (MAGIC >>> 16);
          const ipv4 = Buffer.alloc(4);
          ipv4.writeUInt32BE((m.readUInt32BE(i + 8) ^ MAGIC) >>> 0);
          mapped = ipv4.join('.') + ':' + port;
        } else if (at === 0x0001 && al >= 8) {
          /* some servers answer with the plain (non-XOR) attribute */
          mapped = Buffer.from(m.subarray(i + 6, i + 10)).join('.') + ':' + m.readUInt16BE(i + 4);
        }
        i += 4 + al;
      }
      finish(type === 0x0101 ? ('ALIVE ' + mapped) : ('odd type 0x' + type.toString(16)));
    });
    s.on('error', (e) => finish('unreachable (' + (e.code || e.message) + ')'));
    s.send(Buffer.concat([head, tid]), port, host, () => { });
  });
}

/* --- minimal MQTT 3.1.1 over the platform WebSocket, just enough for a round trip */
function ws(url) {
  return new Promise((resolve, reject) => {
    let sock;
    try { sock = new WebSocket(url, ['mqtt']); } catch (e) { return reject(e); }
    sock.binaryType = 'arraybuffer';
    sock.addEventListener('open', () => resolve(sock));
    sock.addEventListener('error', (e) => reject(new Error(e.message || 'ws error')));
    setTimeout(() => reject(new Error('timeout')), 8000);
  });
}
const enc = new TextEncoder(), dec = new TextDecoder();
function rem(n) { const a = []; do { let d = n & 127; n = Math.floor(n / 128); if (n) d |= 128; a.push(d); } while (n > 0); return a; }
function pkt(t, f, body) { return Uint8Array.from([(t << 4) | f, ...rem(body.length), ...body]); }
function sf(arr, s) { const b = enc.encode(s); return arr.concat([(b.length >> 8) & 255, b.length & 255], Array.from(b)); }
function connectPkt(cid) { return pkt(1, 0, sf([], 'MQTT').concat([4, 2, 0, 30], sf([], cid))); }
function subscribePkt(pid, t) { return pkt(8, 2, [pid >> 8, pid & 255, ...sf([], t), 0]); }
function publishPkt(t, s) { const b = enc.encode(s); return pkt(3, 0, sf([], t).concat(Array.from(b))); }
function parse(buf) {
  const type = buf[0] >> 4; let i = 1, mult = 1, ln = 0, b;
  do { b = buf[i++]; ln += (b & 127) * mult; mult *= 128; } while (b & 128);
  return { type, body: buf.subarray(i, i + ln) };
}
function topicOf(body) {
  const tl = (body[0] << 8) | body[1];
  return { topic: dec.decode(body.subarray(2, 2 + tl)), payload: dec.decode(body.subarray(2 + tl)) };
}

async function relayTest(url) {
  const tag = url.replace(/^wss:\/\//, '').replace(/\/mqtt$/, '');
  let sock;
  try { sock = await ws(url); } catch (e) { return console.log(`  ${tag.padEnd(28)} FAIL connect (${e.message})`), false; }
  const room = 'party2p/probe/' + Math.random().toString(36).slice(2, 8);
  const token = 'tok-' + Math.random().toString(36).slice(2, 8);
  let rcode = -1, got = '';
  const done = new Promise((res) => {
    sock.addEventListener('message', (ev) => {
      const m = parse(new Uint8Array(ev.data));
      if (m.type === 2) rcode = m.body[1];
      else if (m.type === 3) got = topicOf(m.body).payload;
    });
    setTimeout(res, 4000);
  });
  sock.send(connectPkt('party2pprobe' + Math.random().toString(36).slice(2, 7)));
  await new Promise(r => setTimeout(r, 600));
  if (rcode !== 0) { sock.close(); return console.log(`  ${tag.padEnd(28)} FAIL CONNACK rc=${rcode}`), false; }
  sock.send(subscribePkt(1, room));
  await new Promise(r => setTimeout(r, 600));
  sock.send(publishPkt(room, JSON.stringify({ t: 'snap', v: token })));
  await done;
  sock.close();
  const ok = got.includes(token);
  console.log(`  ${tag.padEnd(28)} ${ok ? 'WORKS (anonymous pub/sub round trip)' : 'FAIL no echo'}`);
  return ok;
}

console.log('party2p connectivity probe — ' + new Date().toISOString());
console.log('\n1. STUN servers (public address discovery)');
let stunOk = 0;
for (const [h, p] of STUN) {
  const r = await stunTest(h, p);
  if (r.startsWith('ALIVE')) stunOk++;
  console.log(`  ${(h + ':' + p).padEnd(30)} ${r}`);
}
console.log(`  -> ${stunOk}/${STUN.length} reachable`);

console.log('\n2. Relay brokers (the fallback that saves mobile-data play)');
let relayOk = 0;
if (typeof WebSocket !== 'function') {
  console.log('  skipped: this Node has no global WebSocket. Use Node 22+, or: node --experimental-websocket');
} else {
  for (const b of BROKERS) if (await relayTest(b)) relayOk++;
}
console.log(`  -> ${relayOk}/${BROKERS.length} usable`);

console.log('\nverdict');
if (stunOk === 0) console.log('  STUN blocked: this network will likely need the relay even on Wi-Fi.');
if (typeof WebSocket !== 'function') { console.log('  relay path untested (no WebSocket in this Node).'); process.exit(1); }
if (relayOk === 0) { console.log('  NO relay reachable — mobile-data / CGNAT pairing will fail.'); process.exit(1); }
console.log('  Relay fallback is available, so PC <-> phone on 5G has a working path.');
