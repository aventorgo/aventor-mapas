// Publicado automaticamente pela Cloudflare (Workers Builds) a cada envio para main.
/* AVENTOR – servidor próprio (Cloudflare Worker + D1): marcações de serviços pelos motoristas.
   Contrato: app/servidor/api-marcas-servicos.md
   POST /v1/poi-marcas  { dev, app, marcas:[{id,k,v,ll,nome,tipo,t}] }  -> { ok:true, gravadas:N }
   GET  /v1/poi-marcas?id=<id>                                           -> { marcas:{ k:{v,n} } }
   GET  /v1/saude                                                        -> { ok:true }
   --- v2 "AVENTOR que aprende" (19/12/2026) ---
   POST /v1/aprender  { dev, app, vel:[{c,d,h,v,n}], evit:[{c,d}], parque:[{id,ll,e,t}] }
        c = quadrícula ~200 m "lat_i:lon_i" (lat_i=round(lat/0.002), lon_i=round(lon/0.002)), d = rumo 0-7 (45°), h = hora local 0-23,
        v = velocidade média km/h do camião nesse troço, n = nº de amostras; e = 'cheio'|'meio'|'livre'
   GET  /v1/velocidades?bbox=lon1,lat1,lon2,lat2   -> { cel:[{c,d,v,n}] }  (só com >=5 amostras)
   GET  /v1/evitados?bbox=lon1,lat1,lon2,lat2      -> { cel:[{c,d,m}] }    (m = nº de motoristas, só >=3)
   GET  /v1/parques?id=<id>                         -> { agora:{e,n,t}|null, horas:{ "<dia 0-6>-<hora>": {cheio, n} } }
   Limpeza automática (cron diário): avisos de parque > 180 dias e troços evitados > 120 dias.
   --- v3 Amigos, chat e mural de riscos: ver amigos.js ---
   --- v19 (22/12) Chamadas de voz e vídeo entre amigos: ver chamadas.js ---
   --- v4 Portão de camiões do cliente: ver portoes.js ---
   --- v5 Contas (e-mail + palavra-passe, sem prazo desde a v49): ver contas.js ---
   --- v38 (24/12) Listas de lugares só para uma conta (/v1/conta/listas): ver listas.js ---
   --- v6 Placas de velocidade lidas pela câmara (confirmadas por 2+ camiões): ver placas.js ---
   --- v12 Placas fixas marcadas pelos motoristas (proibido ultrapassar, limite de camiões): ver sinais.js ---
   --- v7 Vias bloqueadas marcadas pelos motoristas (desvio automático): ver bloqueios.js ---
   --- v8 (20/12) GET /v1/config -> { rotas } (servidor de rotas próprio, ver servidor-rotas/); cota diária das velocidades (D1 grátis) ---
   --- v10 (21/12) Cópia de segurança cifrada dos dados do motorista: ver copia.js ---
   --- v11 (21/12) Áudio e fotos no chat dos Amigos: ver amigos.js ---
   --- v26 (22/12) Convide seu amigo: link /c/<código> de cada perfil: ver convites.js ---
   --- v32 (22/12) GET /convite: convite de pré-lançamento, link único, só marca AVENTOR: ver prelancamento.js ---
   --- v45 (26/12) GET /p/<lat>,<lng>?n=<nome>: página de um ponto partilhado, não grava nada: ver pontos.js ---
   --- v56 (30/12) "Criar minha rota": link /r/<código> para outra pessoa marcar a rota: ver pedidorota.js ---
   --- v49 (28/12) App 100% gratuito: contas sem prazo, convite sem dias nem prémios: ver contas.js ---
   --- v57 (1/1/2027) Painel do dono: tempo de uso por conta, downloads e aparelhos novos: ver painel.js ---
   --- v40 (25/12) Parking e área fechados ou abertos (/v1/fechados): ver fechados.js ---
   Precisa de uma base D1 ligada com o nome DB (ver LEIA-ME.md). As tabelas criam-se sozinhas no 1.º pedido. */
import { rotaAmigos, tratarAmigos, limparAmigos, paginaConvite } from './amigos.js';
import { postPortoes, getPortoes, limparPortoes } from './portoes.js';
import { rotaContas, tratarContas, limparContas } from './contas.js';
import { rotaConvites, tratarConvites, paginaConviteApp } from './convites.js';
import { paginaPreLancamento } from './prelancamento.js';
import { paginaPonto } from './pontos.js';
import { rotaPedido, tratarPedido, paginaPedido, limparPedidos } from './pedidorota.js';
import { postPlacas, getPlacas, limparPlacas } from './placas.js';
import { postBloq, getBloq, limparBloq } from './bloqueios.js';
import { tratarOpinioes, limparOpinioes } from './opinioes.js';
import { postFronteiras, getFronteiras, limparFronteiras } from './fronteiras.js';
import { postSinais, getSinais, limparSinais } from './sinais.js';
import { postBalancas, getBalancas, limparBalancas } from './balancas.js';
import { postAlertas, getAlertas, limparAlertas } from './alertas.js';
import { postFechados, getFechados, limparFechados } from './fechados.js';
import { abrirChamadas, fechouApp, limparChamadas } from './chamadas.js';
export { Toque } from './chamadas.js';
import { contaPedido, fecharUso, verUso } from './uso.js';
import { baixou, limparPainel } from './painel.js';
import { rotaCopia, tratarCopia, limparCopia } from './copia.js';
const KEYS = new Set(['toilets', 'shower', 'parking', 'gate', 'rest', 'cafe', 'shop', 'laundry', 'water', 'wifi', 'wash']);   // laundry: lavandaria; water: água para o galão; wifi; wash: lavagem de veículos (28/12)
const VALS = new Set(['free', 'paid', 'tag', 'no', 'yes', 'car', 'truck']);   // car|truck: para quem serve a lavagem
const MAX_MARCAS = 500, MAX_BODY = 200000;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' };
const json = (o, s = 200, extra = {}) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS, ...extra } });
const str = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '');
// quadrícula ~50 m: 0,0005° de latitude ≈ 55 m
const cellOf = ll => (Array.isArray(ll) && ll.length === 2 && isFinite(ll[0]) && isFinite(ll[1]) && Math.abs(ll[1]) <= 90 && Math.abs(ll[0]) <= 180)
  ? Math.round(ll[1] / 0.0005) + ':' + Math.round(ll[0] / 0.0005 * Math.cos(ll[1] * Math.PI / 180)) : null;

let pronto = false;
async function tabelas(env) {
  if (pronto) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS poi (id TEXT PRIMARY KEY, cell TEXT, lon REAL, lat REAL, nome TEXT, tipo TEXT, t INTEGER)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS poi_cell ON poi(cell)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS voto (poi TEXT NOT NULL, k TEXT NOT NULL, dev TEXT NOT NULL, v TEXT NOT NULL, cell TEXT, t INTEGER NOT NULL, PRIMARY KEY (poi, k, dev))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS voto_cell ON voto(cell)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS vel (la INTEGER, lo INTEGER, d INTEGER, soma REAL, n INTEGER, t INTEGER, PRIMARY KEY (la, lo, d))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS evit (la INTEGER, lo INTEGER, d INTEGER, dev TEXT, t INTEGER, PRIMARY KEY (la, lo, d, dev))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS parq (poi TEXT, dev TEXT, wd INTEGER, h INTEGER, e TEXT, t INTEGER, PRIMARY KEY (poi, dev, wd, h))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS parq_poi ON parq(poi, t)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS cota (dia TEXT PRIMARY KEY, n INTEGER)')]);
  pronto = true;
}

async function post(req, env) {
  const len = +(req.headers.get('Content-Length') || 0); if (len > MAX_BODY) return json({ erro: 'demasiado grande' }, 413);
  let b; try { const txt = await req.text(); if (txt.length > MAX_BODY) return json({ erro: 'demasiado grande' }, 413); b = JSON.parse(txt); } catch (e) { return json({ erro: 'JSON inválido' }, 400); }
  const dev = str(b && b.dev, 64); if (!/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return json({ erro: 'dev inválido' }, 400);
  const lista = Array.isArray(b.marcas) ? b.marcas.slice(-MAX_MARCAS) : []; if (!lista.length) return json({ ok: true, gravadas: 0 });
  const agora = Date.now(), st = [], pois = new Map();
  for (const m of lista) {
    if (!m || typeof m !== 'object') continue;
    const id = str(m.id, 120), k = str(m.k, 16), v = m.v == null ? null : str(m.v, 8);
    if (!id || !KEYS.has(k) || (v !== null && !VALS.has(v))) continue;
    const t = Math.min(isFinite(m.t) ? Math.floor(m.t) : agora, agora);
    const ll = Array.isArray(m.ll) ? [Number(m.ll[0]), Number(m.ll[1])] : null, cell = cellOf(ll);
    if (cell) pois.set(id, [id, cell, ll[0], ll[1], str(m.nome, 120), str(m.tipo, 40), t]);
    if (v === null) st.push(env.DB.prepare('DELETE FROM voto WHERE poi=?1 AND k=?2 AND dev=?3 AND t<=?4').bind(id, k, dev, t));
    else st.push(env.DB.prepare('INSERT INTO voto(poi,k,dev,v,cell,t) VALUES(?1,?2,?3,?4,?5,?6) ON CONFLICT(poi,k,dev) DO UPDATE SET v=excluded.v, cell=COALESCE(excluded.cell, voto.cell), t=excluded.t WHERE excluded.t>=voto.t').bind(id, k, dev, v, cell, t));
  }
  for (const p of pois.values()) st.push(env.DB.prepare('INSERT INTO poi(id,cell,lon,lat,nome,tipo,t) VALUES(?1,?2,?3,?4,?5,?6,?7) ON CONFLICT(id) DO UPDATE SET cell=excluded.cell, lon=excluded.lon, lat=excluded.lat, nome=CASE WHEN excluded.nome<>\'\' THEN excluded.nome ELSE poi.nome END, tipo=CASE WHEN excluded.tipo<>\'\' THEN excluded.tipo ELSE poi.tipo END, t=excluded.t').bind(...p));
  if (st.length) await env.DB.batch(st);
  return json({ ok: true, gravadas: st.length - pois.size });
}

async function get(url, env) {
  const id = str(url.searchParams.get('id') || '', 120); if (!id) return json({ erro: 'falta id' }, 400);
  const p = await env.DB.prepare('SELECT cell FROM poi WHERE id=?1').bind(id).first();
  const q = p && p.cell
    ? env.DB.prepare('SELECT k, v, COUNT(*) AS n, MAX(t) AS t FROM (SELECT k, dev, v, MAX(t) AS t FROM voto WHERE poi=?1 OR cell=?2 GROUP BY k, dev) GROUP BY k, v').bind(id, p.cell)
    : env.DB.prepare('SELECT k, v, COUNT(*) AS n, MAX(t) AS t FROM voto WHERE poi=?1 GROUP BY k, v').bind(id);
  const { results } = await q.all(), marcas = {};
  for (const r of results || []) {
    const a = marcas[r.k] || (marcas[r.k] = { v: r.v, n: 0, _n: -1, _t: 0 });
    a.n += r.n;
    if (r.n > a._n || (r.n === a._n && r.t > a._t)) { a.v = r.v; a._n = r.n; a._t = r.t; }
  }
  for (const k in marcas) { delete marcas[k]._n; delete marcas[k]._t; }
  return json({ marcas }, 200, { 'Cache-Control': 'public, max-age=60' });
}


/* ---------- v2: aprender com todos os motoristas ---------- */
const G = 0.002, MAX_ITENS = 1500, COTA_VEL = 60000;
const cel = c => { const m = /^(-?\d{1,6}):(-?\d{1,6})$/.exec(typeof c === 'string' ? c : ''); if (!m) return null; const la = +m[1], lo = +m[2]; return Math.abs(la * G) <= 90 && Math.abs(lo * G) <= 180 ? [la, lo] : null; };
const dir = d => (Number.isInteger(d) && d >= 0 && d <= 7 ? d : null);
const bbox = url => { const b = (url.searchParams.get('bbox') || '').split(',').map(Number); if (b.length !== 4 || b.some(x => !isFinite(x))) return null;
  const [x1, y1, x2, y2] = b; if (Math.abs(x2 - x1) > 1 || Math.abs(y2 - y1) > 1) return null;   // no máximo ~1° x 1° por pedido
  return [Math.floor(Math.min(y1, y2) / G), Math.ceil(Math.max(y1, y2) / G), Math.floor(Math.min(x1, x2) / G), Math.ceil(Math.max(x1, x2) / G)]; };

async function aprender(req, env) {
  let b; try { const txt = await req.text(); if (txt.length > MAX_BODY) return json({ erro: 'demasiado grande' }, 413); b = JSON.parse(txt); } catch (e) { return json({ erro: 'JSON inválido' }, 400); }
  const dev = str(b && b.dev, 64); if (!/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return json({ erro: 'dev inválido' }, 400);
  const agora = Date.now(), st = [];
  /* v8 (20/12): o plano grátis da D1 aceita 100 000 linhas escritas por dia; passando disso TODA a base pára até à meia-noite UTC
     (marcas, amigos, bloqueios…). As velocidades são o que mais escreve → param sozinhas quando o dia chega a COTA_VEL linhas. */
  const dia = new Date(agora).toISOString().slice(0, 10);
  const usadas = ((await env.DB.prepare('SELECT n FROM cota WHERE dia=?1').bind(dia).first()) || {}).n || 0;
  const velOk = usadas < COTA_VEL;
  for (const x of (velOk && Array.isArray(b.vel) ? b.vel : []).slice(0, MAX_ITENS)) {
    const c = x && cel(x.c), d = x && dir(x.d), v = x && Number(x.v), n = x && Math.min(Math.max(1, Math.floor(Number(x.n) || 1)), 60);
    if (!c || d === null || !(v >= 3 && v <= 130)) continue;          // camião: ignora parado e valores impossíveis
    st.push(env.DB.prepare('INSERT INTO vel(la,lo,d,soma,n,t) VALUES(?1,?2,?3,?4,?5,?6) ON CONFLICT(la,lo,d) DO UPDATE SET soma=vel.soma+excluded.soma, n=vel.n+excluded.n, t=excluded.t').bind(c[0], c[1], d, v * n, n, agora));
  }
  for (const x of (Array.isArray(b.evit) ? b.evit : []).slice(0, 200)) {
    const c = x && cel(x.c), d = x && dir(x.d); if (!c || d === null) continue;
    st.push(env.DB.prepare('INSERT INTO evit(la,lo,d,dev,t) VALUES(?1,?2,?3,?4,?5) ON CONFLICT(la,lo,d,dev) DO UPDATE SET t=excluded.t').bind(c[0], c[1], d, dev, agora));
  }
  for (const x of (Array.isArray(b.parque) ? b.parque : []).slice(0, 50)) {
    const id = x && str(x.id, 120), e = x && str(x.e, 8); if (!id || !/^(cheio|meio|livre)$/.test(e)) continue;
    const t = Math.min(isFinite(x.t) ? Math.floor(x.t) : agora, agora), dt = new Date(t);
    // dia e hora em UTC+1 (Europa central); o app pode mandar wd/h locais
    const wd = Number.isInteger(x.wd) && x.wd >= 0 && x.wd <= 6 ? x.wd : new Date(t + 3600000).getUTCDay();
    const h = Number.isInteger(x.h) && x.h >= 0 && x.h <= 23 ? x.h : new Date(t + 3600000).getUTCHours();
    st.push(env.DB.prepare('INSERT INTO parq(poi,dev,wd,h,e,t) VALUES(?1,?2,?3,?4,?5,?6) ON CONFLICT(poi,dev,wd,h) DO UPDATE SET e=excluded.e, t=excluded.t').bind(id, dev, wd, h, e, t));
  }
  if (st.length) st.push(env.DB.prepare('INSERT INTO cota(dia,n) VALUES(?1,?2) ON CONFLICT(dia) DO UPDATE SET n=cota.n+excluded.n').bind(dia, st.length + 1));
  for (let i = 0; i < st.length; i += 100) await env.DB.batch(st.slice(i, i + 100));
  return json({ ok: true, gravadas: st.length, ...(velOk ? {} : { vel: 'cota do dia cheia' }) });
}

async function velocidades(url, env) {
  const q = bbox(url); if (!q) return json({ erro: 'bbox inválida (máx. 1°)' }, 400);
  const { results } = await env.DB.prepare('SELECT la, lo, d, soma, n FROM vel WHERE la BETWEEN ?1 AND ?2 AND lo BETWEEN ?3 AND ?4 AND n >= 5 LIMIT 20000').bind(...q).all();
  return json({ g: G, cel: (results || []).map(r => ({ c: r.la + ':' + r.lo, d: r.d, v: Math.round(r.soma / r.n), n: r.n })) }, 200, { 'Cache-Control': 'public, max-age=3600' });
}

async function evitados(url, env) {
  const q = bbox(url); if (!q) return json({ erro: 'bbox inválida (máx. 1°)' }, 400);
  const { results } = await env.DB.prepare('SELECT la, lo, d, COUNT(*) AS m FROM evit WHERE la BETWEEN ?1 AND ?2 AND lo BETWEEN ?3 AND ?4 GROUP BY la, lo, d HAVING m >= 3 LIMIT 5000').bind(...q).all();
  return json({ g: G, cel: (results || []).map(r => ({ c: r.la + ':' + r.lo, d: r.d, m: r.m })) }, 200, { 'Cache-Control': 'public, max-age=3600' });
}

async function parques(url, env) {
  const id = str(url.searchParams.get('id') || '', 120); if (!id) return json({ erro: 'falta id' }, 400);
  const desde = Date.now() - 2 * 3600000;
  const r1 = await env.DB.prepare('SELECT e, COUNT(*) AS n, MAX(t) AS t FROM parq WHERE poi=?1 AND t>=?2 GROUP BY e ORDER BY n DESC, t DESC').bind(id, desde).all();
  const a = (r1.results || [])[0];
  const r2 = await env.DB.prepare("SELECT wd, h, SUM(CASE WHEN e='cheio' THEN 1.0 WHEN e='meio' THEN 0.5 ELSE 0 END) AS c, COUNT(*) AS n FROM parq WHERE poi=?1 GROUP BY wd, h").bind(id).all();
  const horas = {}; for (const r of r2.results || []) horas[r.wd + '-' + r.h] = { cheio: Math.round(r.c / r.n * 100) / 100, n: r.n };
  return json({ agora: a ? { e: a.e, n: a.n, t: a.t } : null, horas }, 200, { 'Cache-Control': 'public, max-age=120' });
}

async function limpar(env) {
  await tabelas(env);
  const agora = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM parq WHERE t < ?1').bind(agora - 180 * 86400000),
    env.DB.prepare('DELETE FROM evit WHERE t < ?1').bind(agora - 120 * 86400000),
    env.DB.prepare('DELETE FROM cota WHERE dia < ?1').bind(new Date(agora - 7 * 86400000).toISOString().slice(0, 10))]);
}

// nome do APK baixado (30/12): Aventor-v0.114.apk desde a 0.114; antes era AVENTOR.teste.v0.113.apk, e esses ficheiros continuam no ramo
function nomeApk(v) {
  const [a, b = 0] = v.split('.').map(Number);
  return (a > 0 || b >= 114 ? 'Aventor-v' : 'AVENTOR.teste.v') + v + '.apk';
}

export default {
  async fetch(req, env, ctx) {
    contaPedido(env, ctx);
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    try {
      // link curto do APK de teste (utilizador 21/12): /teste = versão mais recente (versao.json do ramo apk-teste), /teste/v0.67 = essa versão (nome do ficheiro em nomeApk)
      if (url.pathname === '/teste' || url.pathname.startsWith('/teste/')) {
        const RAW = 'https://raw.githubusercontent.com/aventorgo/aventor-mapas/apk-teste/';
        let v = url.pathname.replace(/^\/teste\/?/, '').replace(/\/$/, '').replace(/^v/i, '');
        if (!v) { const r = await fetch(RAW + 'versao.json', { cf: { cacheTtl: 300 } }); const j = r.ok ? await r.json().catch(() => null) : null; v = j && j.version; }
        if (!/^\d+(\.\d+)*$/.test(v || '')) return new Response('Versão não encontrada', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
        baixou(req, env, ctx);   // v57: conta os toques no link, ver painel.js
        return new Response(null, { status: 302, headers: { Location: RAW + nomeApk(v), 'Cache-Control': 'no-store' } });
      }
      if (/^\/convite\/?$/.test(url.pathname)) return paginaPreLancamento(req);   // convite de pré-lançamento, só marca AVENTOR (22/12)
      if (url.pathname.startsWith('/a/')) return paginaConvite(url.pathname, req);   // link de convite de amigo (21/12)
      if (url.pathname.startsWith('/c/') && env.DB) return await paginaConviteApp(url.pathname, req, env);   // v26: convite de cada perfil
      if (url.pathname.startsWith('/p/')) return paginaPonto(url, req);   // v45: ponto partilhado, sem base de dados
      if (url.pathname.startsWith('/r/') && env.DB) return await paginaPedido(url, req, env);   // v56: outra pessoa marca a rota do motorista
      if (url.pathname === '/v1/saude') { if (env.DB) await tabelas(env); return json({ ok: true, servico: 'aventor-marcas', versao: 58, base: !!env.DB }); }
      // v8: configuração que o app lê sozinho (zero configuração): endereço do servidor de rotas próprio (wrangler.toml ROTAS_URL; vazio = desligado)
      if (url.pathname === '/v1/config') return json({ rotas: String(env.ROTAS_URL || '') }, 200, { 'Cache-Control': 'public, max-age=600' });
      // v50 (28/12): totais de uso, sem dados pessoais, para avisar antes dos limites grátis, ver uso.js
      if (url.pathname === '/v1/uso' && req.method === 'GET') return env.DB ? json(await verUso(env), 200, { 'Cache-Control': 'public, max-age=900' }) : json({ erro: 'base de dados DB não ligada' }, 500);
      if (url.pathname === '/v1/poi-marcas') {
        if (!env.DB) return json({ erro: 'base de dados DB não ligada' }, 500);
        await tabelas(env);
        if (req.method === 'POST') return await post(req, env);
        if (req.method === 'GET') return await get(url, env);
        return json({ erro: 'método não suportado' }, 405);
      }
      if (url.pathname === '/v1/portoes') {
        if (!env.DB) return json({ erro: 'base de dados DB não ligada' }, 500);
        const [o, st] = req.method === 'POST' ? await postPortoes(req, env) : req.method === 'GET' ? await getPortoes(url, env) : [{ erro: 'método não suportado' }, 405];
        return json(o, st || 200, req.method === 'GET' ? { 'Cache-Control': 'public, max-age=300' } : {});
      }
      if (url.pathname === '/v1/placas') {
        if (!env.DB) return json({ erro: 'base de dados DB não ligada' }, 500);
        const [o, st] = req.method === 'POST' ? await postPlacas(req, env) : req.method === 'GET' ? await getPlacas(url, env) : [{ erro: 'método não suportado' }, 405];
        return json(o, st || 200, req.method === 'GET' ? { 'Cache-Control': 'public, max-age=600' } : {});
      }
      if (url.pathname === '/v1/bloqueios') {
        if (!env.DB) return json({ erro: 'base de dados DB não ligada' }, 500);
        const [o, st] = req.method === 'POST' ? await postBloq(req, env) : req.method === 'GET' ? await getBloq(url, env) : [{ erro: 'método não suportado' }, 405];
        return json(o, st || 200, req.method === 'GET' ? { 'Cache-Control': 'public, max-age=60' } : {});
      }
      // v19 (22/12): chamadas de voz e vídeo entre amigos, ver chamadas.js
      if (url.pathname === '/v1/chamadas' && req.method === 'POST' && env.TOQUE && env.DB) { const [o, st] = await fechouApp(req, env); return json(o, st); }
      if (url.pathname === '/v1/chamadas') return env.TOQUE && env.DB ? abrirChamadas(req, url, env) : json({ erro: 'chamadas não ligadas' }, 503);
      // v18 (21/12): alertas ao vivo (objeto, veículo parado, acidente, animal), ver alertas.js
      if (url.pathname === '/v1/alertas') {
        if (!env.DB) return json({ erro: 'base de dados DB não ligada' }, 500);
        const [o, st] = req.method === 'POST' ? await postAlertas(req, env) : req.method === 'GET' ? await getAlertas(url, env) : [{ erro: 'método não suportado' }, 405];
        return json(o, st || 200, req.method === 'GET' ? { 'Cache-Control': 'public, max-age=30' } : {});
      }
      // v40 (25/12): parking e área fechados ou abertos, ver fechados.js
      if (url.pathname === '/v1/fechados') {
        if (!env.DB) return json({ erro: 'base de dados DB não ligada' }, 500);
        const [o, st] = req.method === 'POST' ? await postFechados(req, env) : req.method === 'GET' ? await getFechados(url, env) : [{ erro: 'método não suportado' }, 405];
        return json(o, st || 200, req.method === 'GET' ? { 'Cache-Control': 'public, max-age=60' } : {});
      }
      // v57 (31/12): balança aberta ou fechada, ver balancas.js
      if (url.pathname === '/v1/balancas') {
        if (!env.DB) return json({ erro: 'base de dados DB não ligada' }, 500);
        const [o, st] = req.method === 'POST' ? await postBalancas(req, env) : req.method === 'GET' ? await getBalancas(url, env) : [{ erro: 'método não suportado' }, 405];
        return json(o, st || 200, req.method === 'GET' ? { 'Cache-Control': 'public, max-age=60' } : {});
      }
      // v12 (21/12): placas fixas marcadas pelos motoristas, ver sinais.js
      if (url.pathname === '/v1/sinais') {
        if (!env.DB) return json({ erro: 'base de dados DB não ligada' }, 500);
        const [o, st] = req.method === 'POST' ? await postSinais(req, env) : req.method === 'GET' ? await getSinais(url, env) : [{ erro: 'método não suportado' }, 405];
        return json(o, st || 200, req.method === 'GET' ? { 'Cache-Control': 'public, max-age=300' } : {});
      }
      // v9 (20/12): fotos e comentários nos pontos + espera nas fronteiras contada pelos motoristas
      if (url.pathname.startsWith('/v1/opinioes')) {
        if (!env.DB) return json({ erro: 'base de dados DB não ligada' }, 500);
        const [o, st, h, raw] = await tratarOpinioes(url.pathname, req, url, env);
        if (o === 'RAW') return new Response(raw, { status: st, headers: { ...CORS, ...h } });
        return json(o, st || 200, h || {});
      }
      if (url.pathname === '/v1/fronteiras') {
        if (!env.DB) return json({ erro: 'base de dados DB não ligada' }, 500);
        const [o, st] = req.method === 'POST' ? await postFronteiras(req, env) : req.method === 'GET' ? await getFronteiras(url, env) : [{ erro: 'método não suportado' }, 405];
        return json(o, st || 200, req.method === 'GET' ? { 'Cache-Control': 'public, max-age=120' } : {});
      }
      // v10 (21/12): cópia de segurança cifrada dos dados do motorista (mudar de telemóvel), ver copia.js
      if (rotaCopia(url.pathname)) { if (!env.DB) return json({ erro: 'base de dados DB não ligada' }, 500); return tratarCopia(req, env, url.pathname, (o, st, ex) => json(o, st, Object.assign({ 'Cache-Control': 'no-store' }, ex || {}))); }
      const fr = rotaPedido(url.pathname);   // v56 (30/12), ver pedidorota.js
      if (fr) { if (!env.DB) return json({ erro: 'base de dados DB não ligada' }, 500); const [o, st] = await tratarPedido(fr, req, env); return json(o, st || 200, { 'Cache-Control': 'no-store' }); }
      const fv = rotaConvites(url.pathname);
      if (fv) { if (!env.DB) return json({ erro: 'base de dados DB não ligada' }, 500); const [o, st] = await tratarConvites(fv, req, env); return json(o, st || 200, { 'Cache-Control': 'no-store' }); }
      const fc = rotaContas(url.pathname);
      if (fc) { if (!env.DB) return json({ erro: 'base de dados DB não ligada' }, 500); const [o, st] = await tratarContas(fc, req, env); return json(o, st || 200, { 'Cache-Control': 'no-store' }); }
      const fa = rotaAmigos(url.pathname);
      if (fa) { if (!env.DB) return json({ erro: 'base de dados DB não ligada' }, 500); const [o, st] = await tratarAmigos(fa, url.pathname, req, env); return json(o, st || 200, { 'Cache-Control': 'no-store' }); }
      const rotas = { '/v1/aprender': ['POST', aprender], '/v1/velocidades': ['GET', velocidades], '/v1/evitados': ['GET', evitados], '/v1/parques': ['GET', parques] };
      const r = rotas[url.pathname];
      if (r) {
        if (!env.DB) return json({ erro: 'base de dados DB não ligada' }, 500);
        if (req.method !== r[0]) return json({ erro: 'método não suportado' }, 405);
        await tabelas(env);
        return await (r[0] === 'POST' ? r[1](req, env) : r[1](url, env));
      }
      return json({ erro: 'não encontrado' }, 404);
    } catch (e) { return json({ erro: 'erro interno' }, 500); }
  },
  async scheduled(ev, env, ctx) { if (env.DB) ctx.waitUntil(Promise.all([tabelas(env).then(() => fecharUso(env)).catch(() => { }), limpar(env), limparAmigos(env), limparPortoes(env), limparPlacas(env), limparBloq(env), limparOpinioes(env), limparFronteiras(env), limparCopia(env), limparSinais(env), limparAlertas(env), limparChamadas(env), limparFechados(env), limparBalancas(env), limparPedidos(env), limparContas(env).then(() => limparPainel(env))])); },
};
