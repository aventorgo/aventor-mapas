/* AVENTOR – portão de camiões do cliente (19/12/2026).
   Problema: a morada de um cliente leva ao escritório; o camião entra por outro portão/cais. Os motoristas ensinam o portão:
   - automático: onde o camião ficou parado ≥3 min perto do destino (só com o SIM "GPS que aprende");
   - manual: o motorista confirma "Este é o portão de camiões".
   POST /v1/portoes { dev, p:[{ ll:[lon,lat], dest:[lon,lat], m:0|1, nome?, t }] }   -> { ok, gravados }
   GET  /v1/portoes?ll=lon,lat                                                     -> { p:[{ ll, n, m, nome, t }] }
        n = motoristas diferentes, m = confirmações manuais. Só devolve portões com m ≥ 1 ou n ≥ 2, até 700 m do destino.
   Quadrículas: destino 0,002° (~200 m), portão 0,0003° (~30 m). Anónimo (dev aleatório do telemóvel). Apaga-se ao fim de 2 anos. */
const GD = 0.002, GP = 0.0003;
const okLL = ll => Array.isArray(ll) && ll.length === 2 && isFinite(ll[0]) && isFinite(ll[1]) && Math.abs(ll[0]) <= 180 && Math.abs(ll[1]) <= 90;
const km = (a, b) => { const R = 6371, r = Math.PI / 180, dl = (b[1] - a[1]) * r, dn = (b[0] - a[0]) * r; const h = Math.sin(dl / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };

let pronto = false;
export async function tabelasPortoes(env) {
  if (pronto) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS portao (dla INTEGER, dlo INTEGER, pla INTEGER, plo INTEGER, dev TEXT, la REAL, lo REAL, m INTEGER, nome TEXT, t INTEGER, PRIMARY KEY (dla, dlo, pla, plo, dev))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS portao_d ON portao(dla, dlo)')]);
  pronto = true;
}

export async function postPortoes(req, env) {
  const txt = await req.text(); if (txt.length > 50000) return [{ erro: 'demasiado grande' }, 413];
  let b; try { b = JSON.parse(txt); } catch (e) { return [{ erro: 'JSON inválido' }, 400]; }
  const dev = typeof b.dev === 'string' ? b.dev.slice(0, 64) : ''; if (!/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return [{ erro: 'dev inválido' }, 400];
  await tabelasPortoes(env);
  const agora = Date.now(), st = [];
  for (const p of (Array.isArray(b.p) ? b.p.slice(0, 50) : [])) {
    if (!p || !okLL(p.ll) || !okLL(p.dest)) continue;
    const ll = [+p.ll[0], +p.ll[1]], d = [+p.dest[0], +p.dest[1]];
    if (km(ll, d) > 0.7) continue;                       // portão longe demais do destino: ignorado
    const m = p.m ? 1 : 0, t = Math.min(isFinite(p.t) ? Math.floor(p.t) : agora, agora), nome = typeof p.nome === 'string' ? p.nome.slice(0, 60) : '';
    st.push(env.DB.prepare('INSERT INTO portao(dla,dlo,pla,plo,dev,la,lo,m,nome,t) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10) ON CONFLICT(dla,dlo,pla,plo,dev) DO UPDATE SET la=excluded.la, lo=excluded.lo, m=MAX(portao.m, excluded.m), nome=CASE WHEN excluded.nome<>\'\' THEN excluded.nome ELSE portao.nome END, t=excluded.t')
      .bind(Math.round(d[1] / GD), Math.round(d[0] / GD), Math.round(ll[1] / GP), Math.round(ll[0] / GP), dev, +ll[1].toFixed(6), +ll[0].toFixed(6), m, nome, t));
  }
  if (st.length) await env.DB.batch(st);
  return [{ ok: true, gravados: st.length }];
}

export async function getPortoes(url, env) {
  const v = (url.searchParams.get('ll') || '').split(',').map(Number); if (!okLL(v)) return [{ erro: 'll=lon,lat' }, 400];
  await tabelasPortoes(env);
  const dla = Math.round(v[1] / GD), dlo = Math.round(v[0] / GD);
  const rs = (await env.DB.prepare('SELECT pla, plo, COUNT(DISTINCT dev) AS n, SUM(m) AS m, AVG(la) AS la, AVG(lo) AS lo, MAX(t) AS t, MAX(nome) AS nome FROM portao WHERE dla BETWEEN ?1 AND ?2 AND dlo BETWEEN ?3 AND ?4 GROUP BY pla, plo').bind(dla - 3, dla + 3, dlo - 3, dlo + 3).all()).results || [];
  const p = rs.map(r => ({ ll: [+r.lo.toFixed(6), +r.la.toFixed(6)], n: r.n, m: r.m, nome: r.nome || '', t: r.t }))
    .filter(r => (r.m >= 1 || r.n >= 2) && km(r.ll, v) <= 0.7)
    .sort((a, b) => (b.m * 3 + b.n) - (a.m * 3 + a.n) || b.t - a.t).slice(0, 5);
  return [{ p }];
}

export async function limparPortoes(env) {
  await tabelasPortoes(env);
  await env.DB.prepare('DELETE FROM portao WHERE t < ?1').bind(Date.now() - 730 * 86400000).run();
}
