/* AVENTOR – parking e área de descanso fechados ou abertos, marcados pelos motoristas (25/12/2026).
   POST /v1/fechados { dev, l:[{ id, v:'fechado'|'aberto'|null, ll:[lon,lat], t }] } -> { ok, gravadas }   (null = tira o que este dev marcou)
   GET  /v1/fechados?bbox=lon1,lat1,lon2,lat2 (máx. 5°) -> { l:[{ p, v, t, n, a:[lon,lat] }] }   v = o mais recente; n = motoristas que dizem o mesmo
   Validade igual à do app (js/fechado.js): fechado 7 dias, aberto 30. Limite: 60 marcas por dev e por dia. */
const DIA = 86400000, VALE = { fechado: 7 * DIA, aberto: 30 * DIA };
let pronto = false;
async function tabelas(env) {
  if (pronto) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS fech (poi TEXT NOT NULL, dev TEXT NOT NULL, v TEXT NOT NULL, lo REAL, la REAL, t INTEGER NOT NULL, PRIMARY KEY (poi, dev))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS fech_la ON fech(la, lo)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS fech_dev ON fech(dev, t)')]);
  pronto = true;
}
export async function postFechados(req, env) {
  const txt = await req.text(); if (txt.length > 20000) return [{ erro: 'demasiado grande' }, 413];
  let b; try { b = JSON.parse(txt); } catch (e) { return [{ erro: 'JSON inválido' }, 400]; }
  const dev = b && b.dev; if (typeof dev !== 'string' || !/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return [{ erro: 'dev inválido' }, 400];
  await tabelas(env); const agora = Date.now(), st = [];
  const n = ((await env.DB.prepare('SELECT COUNT(*) AS n FROM fech WHERE dev=?1 AND t>?2').bind(dev, agora - DIA).first()) || {}).n || 0;
  if (n >= 60) return [{ erro: 'limite do dia' }, 429];
  for (const m of (Array.isArray(b.l) ? b.l : []).slice(0, 60)) {
    const id = m && typeof m.id === 'string' ? m.id : ''; if (!/^[A-Za-z0-9_:.-]{2,120}$/.test(id)) continue;
    const t = Math.min(Number.isFinite(m.t) ? Math.floor(m.t) : agora, agora);
    if (m.v === null) { st.push(env.DB.prepare('DELETE FROM fech WHERE poi=?1 AND dev=?2 AND t<=?3').bind(id, dev, t)); continue; }
    const [lo, la] = Array.isArray(m.ll) ? m.ll.map(Number) : []; if (!Object.hasOwn(VALE, m.v) || !(Math.abs(la) <= 90) || !(Math.abs(lo) <= 180)) continue;
    st.push(env.DB.prepare('INSERT INTO fech(poi,dev,v,lo,la,t) VALUES(?1,?2,?3,?4,?5,?6) ON CONFLICT(poi,dev) DO UPDATE SET v=excluded.v, lo=excluded.lo, la=excluded.la, t=excluded.t WHERE excluded.t>=fech.t').bind(id, dev, m.v, lo, la, t));
  }
  if (st.length) await env.DB.batch(st);
  return [{ ok: true, gravadas: st.length }];
}
export async function getFechados(url, env) {
  const b = (url.searchParams.get('bbox') || '').split(',').map(Number);
  if (b.length !== 4 || b.some(x => !Number.isFinite(x)) || b[2] < b[0] || b[3] < b[1] || b[2] - b[0] > 5 || b[3] - b[1] > 5) return [{ erro: 'bbox=lon1,lat1,lon2,lat2 (máx. 5°)' }, 400];
  await tabelas(env); const agora = Date.now();
  const rs = (await env.DB.prepare('SELECT poi, v, lo, la, t FROM fech WHERE la BETWEEN ?1 AND ?2 AND lo BETWEEN ?3 AND ?4 AND t > CASE v WHEN \'fechado\' THEN ?5 ELSE ?6 END ORDER BY t DESC LIMIT 5000')
    .bind(b[1], b[3], b[0], b[2], agora - VALE.fechado, agora - VALE.aberto).all()).results || [];
  const m = new Map(); for (const r of rs) { const x = m.get(r.poi); if (!x) m.set(r.poi, { p: r.poi, v: r.v, t: r.t, n: 1, a: [r.lo, r.la] }); else if (x.v === r.v) x.n++; }
  return [{ l: [...m.values()] }];
}
export async function limparFechados(env) { await tabelas(env); await env.DB.prepare('DELETE FROM fech WHERE t < ?1').bind(Date.now() - VALE.aberto).run(); }
