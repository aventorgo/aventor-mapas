/* AVENTOR – placas fixas marcadas pelos motoristas (21/12/2026, utilizador na A31: proibido ultrapassar das 7 às 20 h, não existe na OSM).
   Não expiram: a placa fica até os motoristas dizerem que já não existe.
   POST /v1/sinais { dev, k:'ovt'|'lim'|'sos'|'ani'|'len'|'adr', v?, h?, a:[lon,lat], b?:[lon,lat], hdg?:0-359 }  -> { ok, id, estado:'novo'|'confirmado' }
        k='ovt' proibido ultrapassar para camiões; k='lim' limite para camiões (v = 30…100 km/h); k='sos' poste SOS e k='ani' placa de animais, k='len' veículos lentos à direita, k='adr' proibido produtos perigosos (só o ponto a; h, b e v ignorados)
        h = horário "07:00-20:00" ou "Mo-Fr 07:00-20:00" (vazio = sempre); a = início, b = fim, hdg = sentido no início
   POST /v1/sinais { dev, id, nao:1 }   -> já não existe: quem marcou retira logo; de outros, 2 avisos (e mais avisos do que confirmações)
   GET  /v1/sinais?bbox=lon1,lat1,lon2,lat2 (máx. 1°)  -> { s:[{ id, k, v, h, a, b, hdg, n }] }
        n = motoristas que confirmam. O app usa 'ovt' com n>=1 e 'lim' só com n>=2 (ou se for do próprio).
   Sem identidade: só dev (aleatório do telemóvel). */
const PONTO = ['sos', 'ani', 'len', 'adr'], PERTO = 0.003, okLL = ll => Array.isArray(ll) && ll.length === 2 && ll.every(x => typeof x === 'number' && isFinite(x)) && Math.abs(ll[0]) <= 180 && Math.abs(ll[1]) <= 90;
const r6 = x => +(+x).toFixed(6), dif = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
const HORA = /^((Mo|Tu|We|Th|Fr|Sa|Su)(-(Mo|Tu|We|Th|Fr|Sa|Su))? )?([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-4]):[0-5]\d$/;

let pronto = false;
export async function tabelasSinais(env) {
  if (pronto) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS sinal (id INTEGER PRIMARY KEY AUTOINCREMENT, dev TEXT, k TEXT, v INTEGER, h TEXT, alo REAL, ala REAL, blo REAL, bla REAL, hdg INTEGER, t INTEGER, sim INTEGER DEFAULT 1, nao INTEGER DEFAULT 0, fim INTEGER DEFAULT 0)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS sinal_ll ON sinal(ala, alo)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS sinalv (id INTEGER, dev TEXT, v INTEGER, t INTEGER, PRIMARY KEY (id, dev))')]);
  pronto = true;
}

export async function postSinais(req, env) {
  const txt = await req.text(); if (txt.length > 5000) return [{ erro: 'demasiado grande' }, 413];
  let b; try { b = JSON.parse(txt); } catch (e) { return [{ erro: 'JSON inválido' }, 400]; }
  const dev = b && typeof b.dev === 'string' ? b.dev : ''; if (!/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return [{ erro: 'dev inválido' }, 400];
  await tabelasSinais(env);
  const agora = Date.now();
  const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM sinalv WHERE dev = ?1 AND t > ?2').bind(dev, agora - 3600000).first()).n;
  if (n >= 30) return [{ erro: 'demasiadas placas, tente mais tarde' }, 429];
  const votar = (id, v) => env.DB.prepare('INSERT INTO sinalv(id,dev,v,t) VALUES(?1,?2,?3,?4) ON CONFLICT(id,dev) DO UPDATE SET v=?3, t=?4').bind(id, dev, v, agora);
  const contar = id => env.DB.prepare('UPDATE sinal SET sim = (SELECT COUNT(*) FROM sinalv WHERE id = ?1 AND v = 1), nao = (SELECT COUNT(*) FROM sinalv WHERE id = ?1 AND v = 0) WHERE id = ?1').bind(id);

  if (b.nao) {
    const s = await env.DB.prepare('SELECT * FROM sinal WHERE id = ?1 AND fim = 0').bind(Math.floor(+b.id) || 0).first();
    if (!s) return [{ ok: true, estado: 'nada' }];
    await env.DB.batch([votar(s.id, 0), contar(s.id)]);
    const c = await env.DB.prepare('SELECT sim, nao FROM sinal WHERE id = ?1').bind(s.id).first();
    const fecha = s.dev === dev || (c.nao >= 2 && c.nao > c.sim);
    if (fecha) await env.DB.prepare('UPDATE sinal SET fim = ?2 WHERE id = ?1').bind(s.id, agora).run();
    return [{ ok: true, id: s.id, estado: fecha ? 'retirada' : 'aviso' }];
  }

  const k = ['ovt', 'lim', 'sos', 'ani', 'len', 'adr'].includes(b.k) ? b.k : ''; if (!k) return [{ erro: 'k inválido' }, 400];
  const v = k === 'lim' ? +b.v : null; if (k === 'lim' && !(v >= 30 && v <= 100 && v % 5 === 0)) return [{ erro: 'v inválido' }, 400];
  const h = b.h && !PONTO.includes(k) ? String(b.h) : ''; if (h && !HORA.test(h)) return [{ erro: 'h inválido' }, 400];
  if (!okLL(b.a)) return [{ erro: 'a inválido' }, 400];
  const bb = !PONTO.includes(k) && okLL(b.b) && Math.abs(b.b[0] - b.a[0]) < 0.5 && Math.abs(b.b[1] - b.a[1]) < 0.5 ? b.b : null;
  const hdg = typeof b.hdg === 'number' && b.hdg >= 0 && b.hdg <= 360 ? Math.round(b.hdg) % 360 : null, [lo, la] = b.a;
  const cand = (await env.DB.prepare('SELECT * FROM sinal WHERE fim = 0 AND k = ?1 AND ala BETWEEN ?2 AND ?3 AND alo BETWEEN ?4 AND ?5 LIMIT 20')
    .bind(k, la - PERTO, la + PERTO, lo - PERTO * 1.5, lo + PERTO * 1.5).all()).results || [];
  const s = cand.find(x => (x.hdg == null || hdg == null || dif(x.hdg, hdg) < 45) && (k !== 'lim' || x.v === v));
  if (s) {
    const st = [votar(s.id, 1), contar(s.id)];
    if (bb && (s.blo == null || s.dev === dev)) st.push(env.DB.prepare('UPDATE sinal SET blo = ?2, bla = ?3 WHERE id = ?1').bind(s.id, r6(bb[0]), r6(bb[1])));
    if (s.dev === dev) st.push(env.DB.prepare('UPDATE sinal SET h = ?2 WHERE id = ?1').bind(s.id, h));
    await env.DB.batch(st);
    return [{ ok: true, id: s.id, estado: 'confirmado' }];
  }
  const r = await env.DB.prepare('INSERT INTO sinal(dev,k,v,h,alo,ala,blo,bla,hdg,t) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10) RETURNING id')
    .bind(dev, k, v, h, r6(lo), r6(la), bb ? r6(bb[0]) : null, bb ? r6(bb[1]) : null, hdg, agora).first();
  await votar(r.id, 1).run();
  return [{ ok: true, id: r.id, estado: 'novo' }];
}

export async function getSinais(url, env) {
  const b = (url.searchParams.get('bbox') || '').split(',').map(Number);
  if (b.length !== 4 || b.some(x => !isFinite(x)) || b[2] < b[0] || b[3] < b[1] || b[2] - b[0] > 1 || b[3] - b[1] > 1) return [{ erro: 'bbox=lon1,lat1,lon2,lat2 (máx. 1°)' }, 400];
  await tabelasSinais(env);
  const rs = (await env.DB.prepare('SELECT id, k, v, h, alo, ala, blo, bla, hdg, sim FROM sinal WHERE fim = 0 AND ala BETWEEN ?1 AND ?2 AND alo BETWEEN ?3 AND ?4 LIMIT 1000')
    .bind(b[1], b[3], b[0], b[2]).all()).results || [];
  return [{ s: rs.map(r => ({ id: r.id, k: r.k, v: r.v, h: r.h || '', a: [r.alo, r.ala], b: r.blo != null ? [r.blo, r.bla] : null, hdg: r.hdg, n: r.sim })) }];
}

/* só as retiradas saem (90 dias depois) */
export async function limparSinais(env) {
  await tabelasSinais(env);
  const lim = Date.now() - 90 * 86400000;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sinalv WHERE id IN (SELECT id FROM sinal WHERE fim > 0 AND fim < ?1)').bind(lim),
    env.DB.prepare('DELETE FROM sinal WHERE fim > 0 AND fim < ?1').bind(lim)]);
}
