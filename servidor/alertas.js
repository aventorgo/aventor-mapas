/* AVENTOR – alertas ao vivo marcados pelos motoristas (21/12/2026, utilizador na A31 em Nancy: "Tem objetos na via aqui",
   "caminhão parado na via"). Aparecem para quem vem atrás e somem sozinhos.
   POST /v1/alertas { dev, k, a:[lon,lat], hdg?:0-359, h?:ms }  -> { ok, id, estado:'novo'|'confirmado', ate }
        k: objeto (2 h) | carro-parado (1 h) | acidente (2 h) | animal (1 h); h = há quantos ms foi visto (marcado sem rede)
        a menos de ~200 m, mesmo tipo e sentido = confirma e dá mais tempo (máx. 6 h desde a 1.ª marcação)
   POST /v1/alertas { dev, id, sim:1 } ainda está | { dev, id, nao:1 } já não está (quem marcou retira logo; de outros, 2 avisos)
   GET  /v1/alertas?bbox=lon1,lat1,lon2,lat2 (máx. 1°) -> { a:[{ id, k, a, hdg, t, ate, n }] } só os ativos
   Um aviso só já aparece (segurança). Nunca radares nem polícia. Sem identidade: só dev (aleatório). Apagados 2 dias depois de terminarem. */
const H = 3600000, VIDA = { objeto: 2 * H, 'carro-parado': H, acidente: 2 * H, animal: H }, MAXV = 6 * H, PERTO = 0.002;
const okLL = ll => Array.isArray(ll) && ll.length === 2 && ll.every(x => typeof x === 'number' && isFinite(x)) && Math.abs(ll[0]) <= 180 && Math.abs(ll[1]) <= 90;
const r6 = x => +(+x).toFixed(6), dif = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

let pronto = false;
export async function tabelasAlertas(env) {
  if (pronto) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS alerta (id INTEGER PRIMARY KEY AUTOINCREMENT, dev TEXT, k TEXT, lo REAL, la REAL, hdg INTEGER, t INTEGER, ate INTEGER, sim INTEGER DEFAULT 1, nao INTEGER DEFAULT 0)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS alerta_ll ON alerta(la, lo)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS alertav (id INTEGER, dev TEXT, v INTEGER, t INTEGER, PRIMARY KEY (id, dev))')]);
  pronto = true;
}

export async function postAlertas(req, env) {
  const txt = await req.text(); if (txt.length > 2000) return [{ erro: 'demasiado grande' }, 413];
  let b; try { b = JSON.parse(txt); } catch (e) { return [{ erro: 'JSON inválido' }, 400]; }
  const dev = b && typeof b.dev === 'string' ? b.dev : ''; if (!/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return [{ erro: 'dev inválido' }, 400];
  await tabelasAlertas(env);
  const agora = Date.now();
  const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM alertav WHERE dev = ?1 AND t > ?2').bind(dev, agora - H).first()).n;
  if (n >= 30) return [{ erro: 'demasiados avisos, tente mais tarde' }, 429];
  const votar = (id, v) => env.DB.prepare('INSERT INTO alertav(id,dev,v,t) VALUES(?1,?2,?3,?4) ON CONFLICT(id,dev) DO UPDATE SET v=?3, t=?4').bind(id, dev, v, agora);
  const contar = id => env.DB.prepare('UPDATE alerta SET sim = (SELECT COUNT(*) FROM alertav WHERE id = ?1 AND v = 1), nao = (SELECT COUNT(*) FROM alertav WHERE id = ?1 AND v = 0) WHERE id = ?1').bind(id);
  const confirma = async s => { const ate = Math.max(s.ate, Math.min(s.t + MAXV, agora + VIDA[s.k]));
    await env.DB.batch([votar(s.id, 1), contar(s.id), env.DB.prepare('UPDATE alerta SET ate = ?2 WHERE id = ?1').bind(s.id, ate)]);
    return [{ ok: true, id: s.id, estado: 'confirmado', ate }]; };

  if (b.id != null) {
    const s = await env.DB.prepare('SELECT * FROM alerta WHERE id = ?1 AND ate > ?2').bind(Math.floor(+b.id) || 0, agora).first();
    if (!s) return [{ ok: true, estado: 'nada' }];
    if (!b.nao) return confirma(s);
    await env.DB.batch([votar(s.id, 0), contar(s.id)]);
    const nao = (await env.DB.prepare('SELECT nao FROM alerta WHERE id = ?1').bind(s.id).first()).nao, fecha = s.dev === dev || nao >= 2;
    if (fecha) await env.DB.prepare('UPDATE alerta SET ate = ?2 WHERE id = ?1').bind(s.id, agora).run();
    return [{ ok: true, id: s.id, estado: fecha ? 'retirado' : 'aviso' }];
  }

  const k = Object.prototype.hasOwnProperty.call(VIDA, b.k) ? b.k : ''; if (!k) return [{ erro: 'k inválido' }, 400];
  if (!okLL(b.a)) return [{ erro: 'a inválido' }, 400];
  const t = agora - Math.max(0, +b.h || 0); if (t + VIDA[k] <= agora) return [{ ok: true, estado: 'expirado' }];
  const hdg = typeof b.hdg === 'number' && b.hdg >= 0 && b.hdg <= 360 ? Math.round(b.hdg) % 360 : null, [lo, la] = b.a;
  const cand = (await env.DB.prepare('SELECT * FROM alerta WHERE ate > ?1 AND k = ?2 AND la BETWEEN ?3 AND ?4 AND lo BETWEEN ?5 AND ?6 LIMIT 20')
    .bind(agora, k, la - PERTO, la + PERTO, lo - PERTO * 1.5, lo + PERTO * 1.5).all()).results || [];
  const s = cand.find(x => x.hdg == null || hdg == null || dif(x.hdg, hdg) < 60); if (s) return confirma(s);
  const r = await env.DB.prepare('INSERT INTO alerta(dev,k,lo,la,hdg,t,ate) VALUES(?1,?2,?3,?4,?5,?6,?7) RETURNING id').bind(dev, k, r6(lo), r6(la), hdg, t, t + VIDA[k]).first();
  await votar(r.id, 1).run();
  return [{ ok: true, id: r.id, estado: 'novo', ate: t + VIDA[k] }];
}

export async function getAlertas(url, env) {
  const b = (url.searchParams.get('bbox') || '').split(',').map(Number);
  if (b.length !== 4 || b.some(x => !isFinite(x)) || b[2] < b[0] || b[3] < b[1] || b[2] - b[0] > 1 || b[3] - b[1] > 1) return [{ erro: 'bbox=lon1,lat1,lon2,lat2 (máx. 1°)' }, 400];
  await tabelasAlertas(env);
  const rs = (await env.DB.prepare('SELECT id, k, lo, la, hdg, t, ate, sim FROM alerta WHERE ate > ?1 AND la BETWEEN ?2 AND ?3 AND lo BETWEEN ?4 AND ?5 ORDER BY t DESC LIMIT 500')
    .bind(Date.now(), b[1], b[3], b[0], b[2]).all()).results || [];
  return [{ a: rs.map(r => ({ id: r.id, k: r.k, a: [r.lo, r.la], hdg: r.hdg, t: r.t, ate: r.ate, n: r.sim })) }];
}

export async function limparAlertas(env) {
  await tabelasAlertas(env);
  const lim = Date.now() - 48 * H;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM alertav WHERE id IN (SELECT id FROM alerta WHERE ate < ?1)').bind(lim),
    env.DB.prepare('DELETE FROM alerta WHERE ate < ?1').bind(lim)]);
}
