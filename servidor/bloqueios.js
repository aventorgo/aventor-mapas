/* AVENTOR – vias bloqueadas marcadas pelos motoristas (20/12/2026, pedido do utilizador na estrada:
   "marca exatamente a parte que está bloqueada e quem vem depois não passar aí desviando a rota").
   POST /v1/bloqueios { dev, a:[lon,lat], b?:[lon,lat], hdg?:0-359, fim?:0|1 }  -> { ok, id, estado }
        fim=0: "está bloqueada" (novo bloqueio, ou confirma um que já existe a menos de ~200 m)
        fim=1: "já não está bloqueada" (perto de a). Quem marcou fecha logo; de outros, 2 avisos fecham.
   GET  /v1/bloqueios?bbox=lon1,lat1,lon2,lat2 (máx. 1°)             -> { b:[{ id, a, b, h, t, ate, n }] }  só os ativos
   Um aviso só já aparece (segurança: corte de estrada é urgente). Dura 6 h; cada confirmação de outro camião dá mais 6 h
   (no máximo 48 h desde a 1.ª marcação). Sem imagens nem identidade: só dev (aleatório do telemóvel), pontos e horas.
   h = sentido bloqueado (22/12: para não cortar a outra mão); null = os dois ou marca de app antigo.
   Apagados 7 dias depois de terminarem. */
const H6 = 6 * 3600000, MAXV = 48 * 3600000, PERTO = 0.002, DIA = 86400000;
const okLL = ll => Array.isArray(ll) && ll.length === 2 && isFinite(ll[0]) && isFinite(ll[1]) && Math.abs(ll[0]) <= 180 && Math.abs(ll[1]) <= 90;
const r6 = x => +(+x).toFixed(6);

let pronto = false;
export async function tabelasBloq(env) {
  if (pronto) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS bloq (id INTEGER PRIMARY KEY AUTOINCREMENT, dev TEXT, alo REAL, ala REAL, blo REAL, bla REAL, t INTEGER, ate INTEGER, sim INTEGER DEFAULT 1, nao INTEGER DEFAULT 0)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS bloq_ll ON bloq(ala, alo)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS bloqv (id INTEGER, dev TEXT, v INTEGER, t INTEGER, PRIMARY KEY (id, dev))')]);
  try { await env.DB.prepare('ALTER TABLE bloq ADD COLUMN hdg INTEGER').run(); } catch (e) { }   // já existe
  pronto = true;
}

export async function postBloq(req, env) {
  const txt = await req.text(); if (txt.length > 5000) return [{ erro: 'demasiado grande' }, 413];
  let b; try { b = JSON.parse(txt); } catch (e) { return [{ erro: 'JSON inválido' }, 400]; }
  const dev = typeof b.dev === 'string' ? b.dev.slice(0, 64) : ''; if (!/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return [{ erro: 'dev inválido' }, 400];
  if (!okLL(b.a)) return [{ erro: 'a inválido' }, 400];
  const bb = okLL(b.b) && Math.abs(b.b[0] - b.a[0]) < 0.3 && Math.abs(b.b[1] - b.a[1]) < 0.3 ? b.b : null;
  const h = Number.isFinite(b.hdg) ? ((Math.round(b.hdg) % 360) + 360) % 360 : null;
  await tabelasBloq(env);
  const agora = Date.now(), [lo, la] = b.a.map(Number);
  // 15 avisos por telemóvel por hora chegam (evita abusos)
  const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM bloqv WHERE dev = ?1 AND t > ?2').bind(dev, agora - 3600000).first()).n;
  if (n >= 15) return [{ erro: 'demasiados avisos, tente mais tarde' }, 429];
  const perto = await env.DB.prepare('SELECT * FROM bloq WHERE ate > ?1 AND ala BETWEEN ?2 AND ?3 AND alo BETWEEN ?4 AND ?5 AND (?8 IS NULL OR hdg IS NULL OR ABS((hdg - ?8 + 540) % 360 - 180) <= 60) ORDER BY ABS(ala - ?6) + ABS(alo - ?7) LIMIT 1')
    .bind(agora, la - PERTO, la + PERTO, lo - PERTO * 1.5, lo + PERTO * 1.5, la, lo, h).first();
  if (b.fim) {
    if (!perto) return [{ ok: true, estado: 'nada' }];
    const ant = await env.DB.prepare('SELECT v FROM bloqv WHERE id = ?1 AND dev = ?2').bind(perto.id, dev).first();
    const nao = perto.nao + (ant && ant.v === 0 ? 0 : 1), fecha = perto.dev === dev || nao >= 2;
    await env.DB.batch([
      env.DB.prepare('INSERT INTO bloqv(id,dev,v,t) VALUES(?1,?2,0,?3) ON CONFLICT(id,dev) DO UPDATE SET v=0, t=?3').bind(perto.id, dev, agora),
      env.DB.prepare('UPDATE bloq SET nao = ?2, ate = ?3 WHERE id = ?1').bind(perto.id, nao, fecha ? agora : perto.ate)]);
    return [{ ok: true, id: perto.id, estado: fecha ? 'aberta' : 'aviso' }];
  }
  if (perto) {
    const ant = await env.DB.prepare('SELECT v FROM bloqv WHERE id = ?1 AND dev = ?2').bind(perto.id, dev).first();
    const novo = !ant || ant.v !== 1, ate = Math.min(perto.t + MAXV, agora + H6);
    const st = [env.DB.prepare('INSERT INTO bloqv(id,dev,v,t) VALUES(?1,?2,1,?3) ON CONFLICT(id,dev) DO UPDATE SET v=1, t=?3').bind(perto.id, dev, agora),
      env.DB.prepare('UPDATE bloq SET sim = sim + ?2, ate = MAX(ate, ?3)' + (bb && perto.blo == null ? ', blo = ?4, bla = ?5' : '') + ' WHERE id = ?1')
        .bind(...[perto.id, novo ? 1 : 0, ate].concat(bb && perto.blo == null ? [r6(bb[0]), r6(bb[1])] : []))];
    await env.DB.batch(st);
    return [{ ok: true, id: perto.id, estado: 'confirmado' }];
  }
  const r = await env.DB.prepare('INSERT INTO bloq(dev,alo,ala,blo,bla,t,ate,hdg) VALUES(?1,?2,?3,?4,?5,?6,?7,?8) RETURNING id')
    .bind(dev, r6(lo), r6(la), bb ? r6(bb[0]) : null, bb ? r6(bb[1]) : null, agora, agora + H6, h).first();
  await env.DB.prepare('INSERT INTO bloqv(id,dev,v,t) VALUES(?1,?2,1,?3)').bind(r.id, dev, agora).run();
  return [{ ok: true, id: r.id, estado: 'novo' }];
}

export async function getBloq(url, env) {
  const b = (url.searchParams.get('bbox') || '').split(',').map(Number);
  if (b.length !== 4 || b.some(x => !isFinite(x)) || b[2] < b[0] || b[3] < b[1] || b[2] - b[0] > 1 || b[3] - b[1] > 1) return [{ erro: 'bbox=lon1,lat1,lon2,lat2 (máx. 1°)' }, 400];
  await tabelasBloq(env);
  const rs = (await env.DB.prepare('SELECT id, alo, ala, blo, bla, t, ate, sim, hdg FROM bloq WHERE ate > ?1 AND ala BETWEEN ?2 AND ?3 AND alo BETWEEN ?4 AND ?5 LIMIT 500')
    .bind(Date.now(), b[1], b[3], b[0], b[2]).all()).results || [];
  return [{ b: rs.map(r => ({ id: r.id, a: [r.alo, r.ala], b: r.blo != null ? [r.blo, r.bla] : null, h: r.hdg, t: r.t, ate: r.ate, n: r.sim })) }];
}

export async function limparBloq(env) {
  await tabelasBloq(env);
  const lim = Date.now() - 7 * DIA;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM bloqv WHERE id IN (SELECT id FROM bloq WHERE ate < ?1)').bind(lim),
    env.DB.prepare('DELETE FROM bloq WHERE ate < ?1').bind(lim)]);
}
