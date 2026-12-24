/* AVENTOR – fotos e comentários dos motoristas nos postos, parques e áreas (20/12/2026, sem estrelas: o utilizador tirou as
   classificações a 17/12). Anónimo (dev aleatório do telemóvel). Foto já reduzida no telemóvel (JPEG ≤ 900 px, ≤ 250 KB).
   POST /v1/opinioes          { dev, poi, ll:[lon,lat], txt?, foto?: "data:image/jpeg;base64,…" }  -> { ok, id }
   GET  /v1/opinioes?poi=ID                                                                       -> { l:[{ id, txt, foto, t }] }
   GET  /v1/opinioes/foto?id=N                                                                    -> image/jpeg
   POST /v1/opinioes/denuncia { dev, id }  -> { ok }   (2 denúncias de motoristas diferentes escondem; o autor pode apagar)
   POST /v1/opinioes/apagar   { dev, id }  -> { ok }   (só o próprio dev)
   v39 (24/12/2026, comentários em cada ícone do mapa, com o número no balão):
   GET  /v1/opinioes/mapa?bbox=lon1,lat1,lon2,lat2 (máx. 1°) -> { l:[{ p, n, a:[lon,lat], t }] }  n = comentários à vista; t = o mais antigo
   POST /v1/opinioes/editar  { dev, id, txt } -> { ok }   (só o próprio dev)
   POST /v1/opinioes/retirar { dev, poi }     -> { ok }   (quem marcou o ícone tira-o do mapa com os comentários; só chaves mk:)
   Chaves: id do ponto da OSM; s:<tipo>:<id> placa fixa; a:<tipo>:<id> alerta ao vivo; mk:<tipo>:<id> marca de um motorista (o dono é quem
   comenta primeiro: antes disso ela só existe no telemóvel dele). Radar e polícia nunca (lei em vários países).
   Limites: 15 publicações por dev e por dia; texto 280; foto 250 KB. Apaga-se ao fim de 2 anos. */
const okDev = d => typeof d === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(d);
const LIMPA = s => String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
let pronto = false;
export async function tabelasOpinioes(env) {
  if (pronto) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS opin (id INTEGER PRIMARY KEY AUTOINCREMENT, poi TEXT, la REAL, lo REAL, dev TEXT, txt TEXT, foto TEXT, t INTEGER, den INTEGER DEFAULT 0)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS opin_poi ON opin(poi, t)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS opin_dev ON opin(dev, t)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS opin_den (id INTEGER, dev TEXT, PRIMARY KEY (id, dev))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS opin_la ON opin(la, lo)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS opin_dono (poi TEXT PRIMARY KEY, dev TEXT, fim INTEGER DEFAULT 0)')]);
  pronto = true;
}
async function corpo(req, max) { const t = await req.text(); if (t.length > max) return [null, [{ erro: 'demasiado grande' }, 413]]; try { return [JSON.parse(t)]; } catch (e) { return [null, [{ erro: 'JSON inválido' }, 400]]; } }
export async function tratarOpinioes(path, req, url, env) {
  await tabelasOpinioes(env);
  if (path === '/v1/opinioes' && req.method === 'GET') {
    const poi = LIMPA(url.searchParams.get('poi')).slice(0, 120); if (!poi) return [{ erro: 'falta poi' }, 400];
    const rs = (await env.DB.prepare('SELECT id, txt, foto IS NOT NULL AND foto<>\'\' AS f, t FROM opin WHERE poi=?1 AND den<2 ORDER BY t DESC LIMIT 30').bind(poi).all()).results || [];
    return [{ l: rs.map(r => ({ id: r.id, txt: r.txt || '', foto: !!r.f, t: r.t })) }, 200, { 'Cache-Control': 'no-cache' }];
  }
  if (path === '/v1/opinioes/mapa' && req.method === 'GET') {
    const b = (url.searchParams.get('bbox') || '').split(',').map(Number);
    if (b.length !== 4 || b.some(x => !isFinite(x)) || b[2] < b[0] || b[3] < b[1] || b[2] - b[0] > 1 || b[3] - b[1] > 1) return [{ erro: 'bbox=lon1,lat1,lon2,lat2 (máx. 1°)' }, 400];
    const rs = (await env.DB.prepare('SELECT poi, COUNT(*) AS n, MIN(lo) AS lo, MIN(la) AS la, MIN(t) AS t FROM opin WHERE la BETWEEN ?1 AND ?2 AND lo BETWEEN ?3 AND ?4 AND den<2 GROUP BY poi LIMIT 1000').bind(b[1], b[3], b[0], b[2]).all()).results || [];
    return [{ l: rs.map(r => ({ p: r.poi, n: r.n, a: [r.lo, r.la], t: r.t })) }, 200, { 'Cache-Control': 'public, max-age=30' }];
  }
  if (path === '/v1/opinioes/foto' && req.method === 'GET') {
    const id = +url.searchParams.get('id'); if (!(id > 0)) return [{ erro: 'id' }, 400];
    const r = await env.DB.prepare('SELECT foto FROM opin WHERE id=?1 AND den<2').bind(id).first();
    if (!r || !r.foto) return [{ erro: 'não encontrado' }, 404];
    const b64 = r.foto.replace(/^data:image\/jpeg;base64,/, ''), bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    return ['RAW', 200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' }, bin];
  }
  if (req.method !== 'POST') return [{ erro: 'método não suportado' }, 405];
  const [b, err] = await corpo(req, 400000); if (err) return err;
  if (!b || !okDev(b.dev)) return [{ erro: 'dev inválido' }, 400];
  if (path === '/v1/opinioes') {
    const poi = LIMPA(b.poi).slice(0, 120), txt = LIMPA(b.txt).slice(0, 280), foto = typeof b.foto === 'string' ? b.foto : '';
    const ll = Array.isArray(b.ll) ? b.ll.map(Number) : [];
    if (!poi || !(txt || foto)) return [{ erro: 'falta texto ou foto' }, 400];
    if (foto && (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(foto) || foto.length > 340000)) return [{ erro: 'foto inválida (JPEG até 250 KB)' }, 400];
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM opin WHERE dev=?1 AND t>?2').bind(b.dev, Date.now() - 86400000).first();
    if (/^mk:/.test(poi)) {
      if (!/^mk:[a-z-]{2,24}:[A-Za-z0-9_-]{4,40}$/.test(poi) || /^mk:(radar|policia)/.test(poi) || !isFinite(ll[0]) || !isFinite(ll[1])) return [{ erro: 'poi inválido' }, 400];
      const d = await env.DB.prepare('SELECT fim FROM opin_dono WHERE poi=?1').bind(poi).first(); if (d && d.fim) return [{ erro: 'retirado' }, 410];
    }
    if (n && n.n >= 15) return [{ erro: 'limite diário' }, 429];
    const r = await env.DB.prepare('INSERT INTO opin(poi, la, lo, dev, txt, foto, t) VALUES(?1,?2,?3,?4,?5,?6,?7)').bind(poi, isFinite(ll[1]) ? +ll[1] : null, isFinite(ll[0]) ? +ll[0] : null, b.dev, txt, foto || null, Date.now()).run();
    if (/^mk:/.test(poi)) await env.DB.prepare('INSERT OR IGNORE INTO opin_dono(poi, dev) VALUES(?1, ?2)').bind(poi, b.dev).run();
    return [{ ok: true, id: r.meta && r.meta.last_row_id }];
  }
  if (path === '/v1/opinioes/retirar') {
    const poi = LIMPA(b.poi).slice(0, 120), d = await env.DB.prepare('SELECT dev FROM opin_dono WHERE poi=?1').bind(poi).first();
    if (!d) return [{ ok: true, estado: 'nada' }];
    if (d.dev !== b.dev) return [{ erro: 'só quem marcou' }, 403];
    await env.DB.batch([env.DB.prepare('UPDATE opin_dono SET fim=?2 WHERE poi=?1').bind(poi, Date.now()), env.DB.prepare('DELETE FROM opin WHERE poi=?1').bind(poi)]);
    return [{ ok: true, estado: 'retirado' }];
  }
  const id = +b.id; if (!(id > 0)) return [{ erro: 'id' }, 400];
  if (path === '/v1/opinioes/denuncia') {
    await env.DB.prepare('INSERT OR IGNORE INTO opin_den(id, dev) VALUES(?1, ?2)').bind(id, b.dev).run();
    await env.DB.prepare('UPDATE opin SET den=(SELECT COUNT(*) FROM opin_den WHERE opin_den.id=?1) WHERE id=?1').bind(id).run();
    return [{ ok: true }];
  }
  if (path === '/v1/opinioes/editar') {
    const txt = LIMPA(b.txt).slice(0, 280), a = await env.DB.prepare('SELECT foto IS NOT NULL AS f FROM opin WHERE id=?1 AND dev=?2').bind(id, b.dev).first();
    if (!a) return [{ erro: 'não encontrado' }, 404]; if (!txt && !a.f) return [{ erro: 'falta texto' }, 400];
    await env.DB.prepare('UPDATE opin SET txt=?3 WHERE id=?1 AND dev=?2').bind(id, b.dev, txt).run(); return [{ ok: true }];
  }
  if (path === '/v1/opinioes/apagar') { await env.DB.prepare('DELETE FROM opin WHERE id=?1 AND dev=?2').bind(id, b.dev).run(); return [{ ok: true }]; }
  return [{ erro: 'não encontrado' }, 404];
}
export async function limparOpinioes(env) {
  await tabelasOpinioes(env);
  await env.DB.batch([env.DB.prepare('DELETE FROM opin WHERE t < ?1').bind(Date.now() - 730 * 86400000), env.DB.prepare('DELETE FROM opin_den WHERE id NOT IN (SELECT id FROM opin)'),
    env.DB.prepare('DELETE FROM opin_dono WHERE fim > 0 AND fim < ?1').bind(Date.now() - 90 * 86400000)]);
}
