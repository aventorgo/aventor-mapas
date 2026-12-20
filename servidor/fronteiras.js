/* AVENTOR – tempo de espera nas fronteiras, contado pelos próprios motoristas (20/12/2026). Sem fonte oficial grátis para a Europa:
   o app mede sozinho (só com o SIM do "GPS que aprende") quanto tempo o camião andou a < 10 km/h nos últimos 10 km antes de passar
   a fronteira e envia { ll do ponto da fronteira, de, para, min }. Anónimo (dev aleatório).
   POST /v1/fronteiras { dev, f:[{ ll:[lon,lat], de, para, min, t }] }  -> { ok, gravados }
   GET  /v1/fronteiras?ll=lon,lat  -> { agora: { min (mediana), n, t } | null, horas: { "wd-h": { min, n } } }
        agora = últimas 3 h, até ~3 km do ponto; horas = habitual por dia da semana e hora (últimos 90 dias). */
const G = 0.01;
const okLL = ll => Array.isArray(ll) && ll.length === 2 && isFinite(ll[0]) && isFinite(ll[1]) && Math.abs(ll[0]) <= 180 && Math.abs(ll[1]) <= 90;
const cc = s => typeof s === 'string' && /^[a-z]{2}$/.test(s) ? s : '';
let pronto = false;
export async function tabelasFronteiras(env) {
  if (pronto) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS fila (gla INTEGER, glo INTEGER, dev TEXT, de TEXT, para TEXT, min INTEGER, t INTEGER, wd INTEGER, h INTEGER, PRIMARY KEY (gla, glo, dev, t))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS fila_g ON fila(gla, glo, t)')]);
  pronto = true;
}
export async function postFronteiras(req, env) {
  const txt = await req.text(); if (txt.length > 20000) return [{ erro: 'demasiado grande' }, 413];
  let b; try { b = JSON.parse(txt); } catch (e) { return [{ erro: 'JSON inválido' }, 400]; }
  if (typeof b.dev !== 'string' || !/^[A-Za-z0-9_-]{6,64}$/.test(b.dev)) return [{ erro: 'dev inválido' }, 400];
  await tabelasFronteiras(env);
  const agora = Date.now(), st = [];
  for (const f of (Array.isArray(b.f) ? b.f.slice(0, 20) : [])) {
    if (!f || !okLL(f.ll) || !(f.min >= 0 && f.min <= 1440)) continue;
    const t = Math.min(isFinite(f.t) ? Math.floor(f.t) : agora, agora); if (t < agora - 86400000) continue;
    const d = new Date(t);
    st.push(env.DB.prepare('INSERT OR IGNORE INTO fila(gla,glo,dev,de,para,min,t,wd,h) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)')
      .bind(Math.round(f.ll[1] / G), Math.round(f.ll[0] / G), b.dev, cc(f.de), cc(f.para), Math.round(f.min), t, d.getUTCDay(), d.getUTCHours()));
  }
  if (st.length) await env.DB.batch(st);
  return [{ ok: true, gravados: st.length }];
}
const med = a => { a = a.slice().sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
export async function getFronteiras(url, env) {
  const v = (url.searchParams.get('ll') || '').split(',').map(Number); if (!okLL(v)) return [{ erro: 'll=lon,lat' }, 400];
  await tabelasFronteiras(env);
  const la = Math.round(v[1] / G), lo = Math.round(v[0] / G), agora = Date.now();
  const rs = (await env.DB.prepare('SELECT min, t, wd, h FROM fila WHERE gla BETWEEN ?1 AND ?2 AND glo BETWEEN ?3 AND ?4 AND t > ?5').bind(la - 3, la + 3, lo - 3, lo + 3, agora - 90 * 86400000).all()).results || [];
  const rec = rs.filter(r => r.t > agora - 3 * 3600000);
  const horas = {}; const by = {}; rs.forEach(r => { (by[r.wd + '-' + r.h] = by[r.wd + '-' + r.h] || []).push(r.min); });
  Object.keys(by).forEach(k => { if (by[k].length >= 2) horas[k] = { min: med(by[k]), n: by[k].length }; });
  return [{ agora: rec.length ? { min: med(rec.map(r => r.min)), n: rec.length, t: Math.max(...rec.map(r => r.t)) } : null, horas }];
}
export async function limparFronteiras(env) { await tabelasFronteiras(env); await env.DB.prepare('DELETE FROM fila WHERE t < ?1').bind(Date.now() - 120 * 86400000).run(); }
