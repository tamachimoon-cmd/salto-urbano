// Salto Urbano — API única (Upstash Redis via REST, sem dependências)
const RURL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const RTOK = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

const ROOM_MAX = 6;          // jogadores por corrida
const LOBBY_MS = 12000;      // tempo de sala antes da largada
const RACE_MS = 120000;      // duração máxima da corrida
const STALE_MS = 6000;       // sem sinal por esse tempo = desconectado
const POINTS = [10, 6, 4, 3, 2, 1];

async function redis(cmds) {
  const r = await fetch(RURL + '/pipeline', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + RTOK, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds)
  });
  if (!r.ok) throw new Error('redis ' + r.status);
  return (await r.json()).map(x => x.result);
}
const clean = s => (String(s || '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 14)) || 'Anônimo';
const cid = s => String(s || '').replace(/[^a-z0-9]/gi, '').slice(0, 24);
const num = (v, a, b) => Math.max(a, Math.min(b, Math.round(+v || 0)));
const obj = arr => { const o = {}; for (let i = 0; arr && i < arr.length; i += 2) o[arr[i]] = arr[i + 1]; return o; };
const pairs = arr => { const o = []; for (let i = 0; arr && i < arr.length; i += 2) o.push({ n: arr[i], s: +arr[i + 1] }); return o; };
const today = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
const players = flat => { const o = obj(flat); for (const k in o) { try { o[k] = JSON.parse(o[k]); } catch (e) { delete o[k]; } } return o; };

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!RURL || !RTOK) return res.status(503).json({ error: 'offline' });
  const b = (req.method === 'POST' ? req.body : req.query) || {};
  const now = Date.now();
  try {
    switch (b.action) {
      case 'hello': {
        const out = await redis([
          ['ZADD', 'online', now, cid(b.id) || 'x'],
          ['ZREMRANGEBYSCORE', 'online', 0, now - 40000],
          ['ZCARD', 'online']
        ]);
        return res.json({ online: out[2], now });
      }
      case 'board': {
        const day = today();
        const out = await redis([
          ['ZREVRANGE', 'rank:pts', 0, 9, 'WITHSCORES'],
          ['ZREVRANGE', 'daily:' + day, 0, 9, 'WITHSCORES']
        ]);
        return res.json({ pts: pairs(out[0]), daily: pairs(out[1]), day, now });
      }
      case 'score': { // pontuação do desafio diário
        const day = today();
        await redis([
          ['ZADD', 'daily:' + day, 'GT', num(b.score, 0, 1e6), clean(b.name)],
          ['EXPIRE', 'daily:' + day, 259200]
        ]);
        return res.json({ ok: true, now });
      }
      case 'join': {
        const id = cid(b.id); if (!id) return res.status(400).json({ error: 'id' });
        let room = null, seed = 0, start = 0;
        const tryRoom = async r => {
          if (!r) return false;
          const [m, n] = await redis([['HGETALL', 'race:' + r + ':m'], ['HLEN', 'race:' + r + ':p']]);
          const meta = obj(m);
          if (!meta.start || +meta.start - now < 2500 || n >= ROOM_MAX) return false;
          room = r; seed = +meta.seed; start = +meta.start; return true;
        };
        const [open] = await redis([['GET', 'race:open']]);
        if (!(await tryRoom(open))) {
          const nr = now.toString(36) + Math.random().toString(36).slice(2, 6);
          const [ok] = await redis([['SET', 'race:open', nr, 'NX', 'PX', LOBBY_MS - 2500]]);
          if (ok !== 'OK') { const [o2] = await redis([['GET', 'race:open']]); await tryRoom(o2); }
          if (!room) {
            room = nr; seed = (Math.random() * 2 ** 31) | 0; start = now + LOBBY_MS;
            if (ok !== 'OK') await redis([['SET', 'race:open', nr, 'PX', LOBBY_MS - 2500]]);
            await redis([['HSET', 'race:' + room + ':m', 'seed', seed, 'start', start], ['EXPIRE', 'race:' + room + ':m', 600]]);
          }
        }
        const me = JSON.stringify({ n: clean(b.name), k: cid(b.skin), c: cid(b.char), x: 0, y: 0, d: 0, s: 0, t: now });
        const out = await redis([['HSET', 'race:' + room + ':p', id, me], ['EXPIRE', 'race:' + room + ':p', 600], ['HGETALL', 'race:' + room + ':p']]);
        return res.json({ room, seed, start, now, players: players(out[2]) });
      }
      case 'tick': {
        const room = cid(b.room), id = cid(b.id);
        const st = JSON.stringify({ n: clean(b.name), k: cid(b.skin), c: cid(b.char), x: num(b.x, -1e3, 1e7), y: num(b.y, -3000, 3000), d: b.d ? 1 : 0, s: num(b.s, 0, 1e6), t: now });
        const out = await redis([['HSET', 'race:' + room + ':p', id, st], ['HGETALL', 'race:' + room + ':p']]);
        return res.json({ now, players: players(out[1]) });
      }
      case 'finish': {
        const room = cid(b.room), id = cid(b.id);
        const [m, p] = await redis([['HGETALL', 'race:' + room + ':m'], ['HGETALL', 'race:' + room + ':p']]);
        const meta = obj(m), ps = players(p);
        if (!meta.start || !ps[id]) return res.status(404).json({ error: 'room' });
        const done = now > +meta.start + RACE_MS + 5000 || Object.values(ps).every(x => x.d || now - x.t > STALE_MS);
        if (!done) return res.json({ wait: true, now, players: ps });
        const order = Object.entries(ps).sort((a, c) => c[1].s - a[1].s);
        const place = order.findIndex(e => e[0] === id) + 1;
        const pts = order.length < 2 ? 1 : (POINTS[place - 1] || 1);
        const [first] = await redis([['SET', 'race:' + room + ':aw:' + id, 1, 'NX', 'EX', 600]]);
        if (first === 'OK') await redis([['ZINCRBY', 'rank:pts', pts, ps[id].n]]);
        return res.json({ done: true, place, pts, total: order.length, now, players: ps });
      }
      default:
        return res.status(400).json({ error: 'action' });
    }
  } catch (e) {
    return res.status(500).json({ error: 'server' });
  }
};
