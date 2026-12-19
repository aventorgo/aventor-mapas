/* AVENTOR – placas de velocidade lidas pela câmara do telemóvel (19/12/2026).
   O telemóvel NÃO envia imagens: só "placa de X km/h neste ponto, neste sentido".
   POST /v1/placas { dev, p:[{ ll:[lon,lat], d:0-7, v, sub:0|1, t }] }       -> { ok, gravadas }
        d = sentido de marcha em 8 partes de 45°, v = 10..130, sub = tinha placa adicional por baixo (ex.: camiões, chuva).
   GET  /v1/placas?bbox=lon1,lat1,lon2,lat2 (máx. 0,5°)                     -> { p:[{ ll, d, v, n, sub }] }
        Só devolve uma placa confirmada por pelo menos 2 camiões diferentes, com pelo menos 2/3 dos camiões a ler o mesmo valor.
   Quadrícula 0,0005° (~55 m) por sentido. Cada camião conta uma vez (fica a última leitura dele). Leituras com mais de 1 ano não contam e são apagadas. */
const G = 0.0005, VALIDOS = new Set([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130]), ANO = 365 * 86400000;
const okLL = ll => Array.isArray(ll) && ll.length === 2 && isFinite(ll[0]) && isFinite(ll[1]) && Math.abs(ll[0]) <= 180 && Math.abs(ll[1]) <= 90;

let pronto = false;
export async function tabelasPlacas(env) {
  if (pronto) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS placa (la INTEGER, lo INTEGER, d INTEGER, dev TEXT, v INTEGER, sub INTEGER, pla REAL, plo REAL, t INTEGER, PRIMARY KEY (la, lo, d, dev))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS placa_ll ON placa(la, lo)')]);
  pronto = true;
}

export async function postPlacas(req, env) {
  const txt = await req.text(); if (txt.length > 50000) return [{ erro: 'demasiado grande' }, 413];
  let b; try { b = JSON.parse(txt); } catch (e) { return [{ erro: 'JSON inválido' }, 400]; }
  const dev = typeof b.dev === 'string' ? b.dev.slice(0, 64) : ''; if (!/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return [{ erro: 'dev inválido' }, 400];
  await tabelasPlacas(env);
  const agora = Date.now(), st = [];
  for (const p of (Array.isArray(b.p) ? b.p.slice(0, 100) : [])) {
    if (!p || !okLL(p.ll) || !VALIDOS.has(+p.v)) continue;
    const d = Math.floor(+p.d); if (!(d >= 0 && d <= 7)) continue;
    const t = Math.min(isFinite(p.t) ? Math.floor(p.t) : agora, agora); if (t < agora - ANO) continue;
    const lo = +p.ll[0], la = +p.ll[1];
    st.push(env.DB.prepare('INSERT INTO placa(la,lo,d,dev,v,sub,pla,plo,t) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9) ON CONFLICT(la,lo,d,dev) DO UPDATE SET v=excluded.v, sub=excluded.sub, pla=excluded.pla, plo=excluded.plo, t=excluded.t WHERE excluded.t >= placa.t')
      .bind(Math.round(la / G), Math.round(lo / G), d, dev, +p.v, p.sub ? 1 : 0, +la.toFixed(6), +lo.toFixed(6), t));
  }
  if (st.length) await env.DB.batch(st);
  return [{ ok: true, gravadas: st.length }];
}

export async function getPlacas(url, env) {
  const b = (url.searchParams.get('bbox') || '').split(',').map(Number);
  if (b.length !== 4 || b.some(x => !isFinite(x)) || b[2] < b[0] || b[3] < b[1] || b[2] - b[0] > 0.5 || b[3] - b[1] > 0.5) return [{ erro: 'bbox=lon1,lat1,lon2,lat2 (máx. 0,5°)' }, 400];
  await tabelasPlacas(env);
  const rs = (await env.DB.prepare('SELECT la, lo, d, v, COUNT(*) AS n, SUM(sub) AS sub, AVG(pla) AS pla, AVG(plo) AS plo FROM placa WHERE la BETWEEN ?1 AND ?2 AND lo BETWEEN ?3 AND ?4 AND t > ?5 GROUP BY la, lo, d, v')
    .bind(Math.round(b[1] / G), Math.round(b[3] / G), Math.round(b[0] / G), Math.round(b[2] / G), Date.now() - ANO).all()).results || [];
  const cel = new Map();
  for (const r of rs) { const k = r.la + ':' + r.lo + ':' + r.d; (cel.get(k) || cel.set(k, []).get(k)).push(r); }
  const p = [];
  for (const lista of cel.values()) {
    const tot = lista.reduce((s, r) => s + r.n, 0), top = lista.sort((a, c) => c.n - a.n)[0];
    if (top.n >= 2 && top.n * 3 >= tot * 2) p.push({ ll: [+top.plo.toFixed(6), +top.pla.toFixed(6)], d: top.d, v: top.v, n: top.n, sub: top.sub * 2 >= top.n ? 1 : 0 });
  }
  return [{ p: p.slice(0, 2000) }];
}

export async function limparPlacas(env) {
  await tabelasPlacas(env);
  await env.DB.prepare('DELETE FROM placa WHERE t < ?1').bind(Date.now() - ANO).run();
}
