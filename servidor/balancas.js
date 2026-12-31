/* AVENTOR – balança rodoviária aberta ou fechada, dita por quem passou (31/12/2026). Vale 2 horas.
   POST /v1/balancas { dev, a:[lon,lat], v:1|0 (aberta|fechada), hdg?:0-359, s?:segundos desde que passou } -> { ok }
   GET  /v1/balancas?bbox=lon1,lat1,lon2,lat2 (máx. 1°) -> { b:[{ a, v, hdg, s }] }   s = segundos desde a resposta (relógio do telemóvel não conta); a mais recente primeiro
   Uma resposta por dev e por balança: a nova substitui. Sem identidade: só dev (aleatório do telemóvel), que nunca sai no GET. */
const VALE = 7200000;
let pronto = false;
async function tabelas(env) {
  if (pronto) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS balest (cel TEXT NOT NULL, dev TEXT NOT NULL, v INTEGER NOT NULL, lo REAL, la REAL, hdg INTEGER, t INTEGER NOT NULL, PRIMARY KEY (cel, dev))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS balest_la ON balest(la, lo)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS balest_dev ON balest(dev, t)')]);
  pronto = true;
}
export async function postBalancas(req, env) {
  const txt = await req.text(); if (txt.length > 2000) return [{ erro: 'demasiado grande' }, 413];
  let b; try { b = JSON.parse(txt); } catch (e) { return [{ erro: 'JSON inválido' }, 400]; }
  const dev = b && b.dev; if (typeof dev !== 'string' || !/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return [{ erro: 'dev inválido' }, 400];
  const [lo, la] = Array.isArray(b.a) && b.a.length === 2 ? b.a : []; if (!Number.isFinite(lo) || !Number.isFinite(la) || Math.abs(la) > 90 || Math.abs(lo) > 180) return [{ erro: 'a inválido' }, 400];
  if (b.v !== 0 && b.v !== 1) return [{ erro: 'v inválido' }, 400];
  const hdg = Number.isFinite(b.hdg) && b.hdg >= 0 && b.hdg <= 360 ? Math.round(b.hdg) % 360 : null, agora = Date.now(), t = agora - (Number.isFinite(b.s) && b.s > 0 ? Math.round(b.s) * 1000 : 0);
  if (agora - t >= VALE) return [{ ok: true }];
  await tabelas(env);
  const n = ((await env.DB.prepare('SELECT COUNT(*) AS n FROM balest WHERE dev = ?1 AND t > ?2').bind(dev, agora - 3600000).first()) || {}).n || 0;
  if (n >= 30) return [{ erro: 'demasiadas respostas, tente mais tarde' }, 429];
  const cel = Math.round(la / 0.001) + ':' + Math.round(lo / 0.001) + ':' + (hdg == null ? '' : Math.floor(((hdg + 45) % 360) / 90));
  await env.DB.prepare('INSERT INTO balest(cel,dev,v,lo,la,hdg,t) VALUES(?1,?2,?3,?4,?5,?6,?7) ON CONFLICT(cel,dev) DO UPDATE SET v=excluded.v, lo=excluded.lo, la=excluded.la, hdg=excluded.hdg, t=excluded.t WHERE excluded.t >= balest.t')
    .bind(cel, dev, b.v, +lo.toFixed(6), +la.toFixed(6), hdg, t).run();
  return [{ ok: true }];
}
export async function getBalancas(url, env) {
  const b = (url.searchParams.get('bbox') || '').split(',').map(Number);
  if (b.length !== 4 || b.some(x => !Number.isFinite(x)) || b[2] < b[0] || b[3] < b[1] || b[2] - b[0] > 1 || b[3] - b[1] > 1) return [{ erro: 'bbox=lon1,lat1,lon2,lat2 (máx. 1°)' }, 400];
  await tabelas(env); const agora = Date.now();
  const rs = (await env.DB.prepare('SELECT v, lo, la, hdg, t FROM balest WHERE la BETWEEN ?1 AND ?2 AND lo BETWEEN ?3 AND ?4 AND t > ?5 ORDER BY t DESC LIMIT 500').bind(b[1], b[3], b[0], b[2], agora - VALE).all()).results || [];
  return [{ b: rs.map(r => ({ a: [r.lo, r.la], v: r.v, hdg: r.hdg, s: Math.round((agora - r.t) / 1000) })) }];
}
export async function limparBalancas(env) { await tabelas(env); await env.DB.prepare('DELETE FROM balest WHERE t < ?1').bind(Date.now() - VALE).run(); }
