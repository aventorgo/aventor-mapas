/* AVENTOR – "Criar minha rota" (v56, 30/12/2026, Júlio: "um link para a pessoa e ela planejar a tua rota").
   O motorista cria um link no app, outra pessoa marca a rota na página /r/<código> (sem app, sem conta) e o app do motorista busca os pontos.
   Só passam por aqui os pontos marcados e o nome do lugar de cada um. Nem nome, nem e-mail, nem posição, nem medidas de quem pediu ou de quem marcou.
   POST /v1/rota/nova   { dev, seg, tipo? }        -> { cod, link, ate }     tipo = truck|auto|motorcycle (só para a prévia da página)
   POST /v1/rota/envia  { cod, pts:[[lon,lat,nome]] } -> { ok }              uma vez por link (409 = já enviada, 410 = link vencido)
   POST /v1/rota/busca  { cod, seg }               -> { e:'espera'|'chegou'|'fim', pts? }
   POST /v1/rota/recebi { cod, seg }               -> { ok }                 o app já guardou: os pontos são apagados aqui na hora
   POST /v1/rota/apaga  { cod, seg }               -> { ok }                 o motorista cancelou o link
   GET  /r/<código>                                -> página para marcar a rota
   O segredo (seg) fica só no app; aqui guarda-se SHA-256(seg). O link vale 7 dias; depois a linha inteira é apagada (cron). */
const DIA = 86400000, VALE = 7 * DIA, ALFA = 'abcdefghjkmnpqrstuvwxyz23456789', MAX_DEV = 20, MAX_DIA = 2000, MAX_PTS = 22;
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async t => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
const COD = /^[a-hjkmnp-z2-9]{10}$/, SEG = /^[A-Za-z0-9_-]{32,64}$/;
/* nome do lugar: texto de fora; 60 letras, sem controlos, sem texto invertido e sem endereços de site */
const nome = n => { const t = (typeof n === 'string' ? n : '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim(); return /https?:|www\.|:\/\//i.test(t) ? '' : t; };
const num = (v, m) => typeof v === 'number' && isFinite(v) && Math.abs(v) <= m;

let pronto = false;
async function tabela(env) {
  if (pronto) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS pedirota (cod TEXT PRIMARY KEY, seg TEXT, dev TEXT, tipo TEXT, t INTEGER, e INTEGER, pts TEXT)'),   // e: 0 à espera, 1 enviada, 2 recebida
    env.DB.prepare('CREATE INDEX IF NOT EXISTS pedirota_t ON pedirota(t)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS pedirota_dev ON pedirota(dev, t)')]);
  pronto = true;
}
const acha = (env, cod) => (COD.test(cod || '') ? env.DB.prepare('SELECT cod, seg, tipo, t, e, pts FROM pedirota WHERE cod=?1 AND t>?2').bind(cod, Date.now() - VALE).first() : null);

async function nova(env, b, origem) {
  if (!SEG.test(b.seg || '') || !/^[A-Za-z0-9_-]{6,64}$/.test(b.dev || '')) return [{ erro: 'pedido inválido' }, 400];
  const agora = Date.now(), dev = (await sha('rota:' + b.dev)).slice(0, 24), tipo = /^(auto|motorcycle)$/.test(b.tipo || '') ? b.tipo : 'truck';
  const q = await env.DB.prepare('SELECT COUNT(*) AS n, SUM(dev=?2) AS d FROM pedirota WHERE t>?1').bind(agora - DIA, dev).first();
  if (q && (q.d >= MAX_DEV || q.n >= MAX_DIA)) return [{ erro: 'Tente de novo amanhã' }, 429];   // protege a base grátis
  const cod = [...crypto.getRandomValues(new Uint8Array(10))].map(x => ALFA[x % ALFA.length]).join('');
  await env.DB.prepare('INSERT INTO pedirota(cod,seg,dev,tipo,t,e) VALUES(?1,?2,?3,?4,?5,0)').bind(cod, await sha(b.seg), dev, tipo, agora).run();
  return [{ cod, link: origem + '/r/' + cod, ate: agora + VALE }];
}
async function envia(env, b) {
  const l = Array.isArray(b.pts) ? b.pts : []; if (l.length < 2 || l.length > MAX_PTS || !l.every(p => Array.isArray(p) && num(p[0], 180) && num(p[1], 90))) return [{ erro: 'pontos inválidos' }, 400];
  const r = await acha(env, b.cod); if (!r) return [{ erro: 'link vencido' }, 410]; if (r.e) return [{ erro: 'já enviada' }, 409];
  const pts = JSON.stringify(l.map(p => [+p[0].toFixed(5), +p[1].toFixed(5), nome(p[2])]));
  const u = await env.DB.prepare('UPDATE pedirota SET e=1, pts=?2 WHERE cod=?1 AND e=0').bind(r.cod, pts).run();
  return u.meta && u.meta.changes ? [{ ok: true }] : [{ erro: 'já enviada' }, 409];
}
async function dono(env, b) { const r = SEG.test(b.seg || '') && await acha(env, b.cod); return r && r.seg === await sha(b.seg) ? r : null; }
async function busca(env, b) { const r = await dono(env, b); if (!r || r.e === 2) return [{ e: 'fim' }]; return r.e === 1 ? [{ e: 'chegou', pts: JSON.parse(r.pts) }] : [{ e: 'espera' }]; }
async function recebi(env, b) { const r = await dono(env, b); if (r && r.e === 1) await env.DB.prepare('UPDATE pedirota SET e=2, pts=NULL WHERE cod=?1').bind(r.cod).run(); return [{ ok: true }]; }
async function apaga(env, b) { const r = await dono(env, b); if (r) await env.DB.prepare('DELETE FROM pedirota WHERE cod=?1').bind(r.cod).run(); return [{ ok: true }]; }

const FN = { nova, envia, busca, recebi, apaga };
export const rotaPedido = p => { const m = /^\/v1\/rota\/(nova|envia|busca|recebi|apaga)$/.exec(p); return m ? m[1] : null; };
export async function tratarPedido(f, req, env) {
  if (req.method !== 'POST') return [{ erro: 'método não suportado' }, 405];
  let b; try { const t = await req.text(); if (t.length > 8000) return [{ erro: 'grande demais' }, 413]; b = JSON.parse(t); } catch (e) { return [{ erro: 'JSON inválido' }, 400]; }
  if (!b || typeof b !== 'object') return [{ erro: 'JSON inválido' }, 400];
  await tabela(env); return FN[f](env, b, new URL(req.url).origin);
}
export async function limparPedidos(env) { await tabela(env); await env.DB.prepare('DELETE FROM pedirota WHERE t<?1').bind(Date.now() - VALE).run(); }

/* ---------- a página ---------- */
const T = {
  br: ['pt-BR', 'Marque a rota no mapa', 'Não precisa ter o Aventor.', 'Criar a rota', 'Abrindo o mapa…'], pt: ['pt-PT', 'Marque a rota no mapa', 'Não precisa de ter o Aventor.', 'Criar a rota', 'A abrir o mapa…'],
  es: ['es', 'Marca la ruta en el mapa', 'No necesitas tener Aventor.', 'Crear la ruta', 'Abriendo el mapa…'], fr: ['fr', 'Tracez l’itinéraire sur la carte', 'Pas besoin d’avoir Aventor.', 'Créer l’itinéraire', 'Ouverture de la carte…'],
  en: ['en', 'Mark the route on the map', 'You don’t need Aventor.', 'Create the route', 'Opening the map…'] };
const lingua = req => { const a = (req.headers.get('Accept-Language') || 'pt-BR').toLowerCase(); return /^pt-pt/.test(a) ? 'pt' : /^pt/.test(a) ? 'br' : T[a.slice(0, 2)] ? a.slice(0, 2) : 'en'; };
const RISCA = '<svg viewBox="0 0 24 24"><path d="M3 19c5 1 4-6 8-6s2 5 6 4"/><path d="M14 9.5L19.5 4 21 5.5 15.5 11l-2.3.8z"/></svg>';
export async function paginaPedido(url, req, env) {
  const m = /^\/r\/([a-z0-9]{10})\/?$/.exec(url.pathname); let r = null; if (m) { await tabela(env); r = await acha(env, m[1]); }
  const g = lingua(req), [l, tit, sub, h1, abre] = T[g], rotas = /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(String(env.ROTAS_URL || '')) ? env.ROTAS_URL : '';
  const cfg = JSON.stringify({ cod: r ? r.cod : '', e: r ? (r.e ? 'usado' : 'livre') : 'vencido', tipo: r ? r.tipo : 'truck', g, rotas });   // só valores nossos: nada de fora entra aqui
  const html = `<!doctype html><html lang="${l}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><meta name="theme-color" content="#0c1628">
<title>${h1} · AVENTOR</title><meta property="og:site_name" content="AVENTOR"><meta property="og:title" content="🚛 ${tit}"><meta property="og:description" content="${sub}"><meta property="og:type" content="website"><meta property="og:image" content="${url.origin}/rota-link/logo.png"><meta name="twitter:card" content="summary">
<link rel="icon" href="data:,"><link rel="stylesheet" href="/rota-link/maplibre-gl.css"><link rel="stylesheet" href="/rota-link/tela.css"></head><body>
<main id="tela"><header id="topo"><h1>${h1}</h1><img src="/rota-link/logo.png" alt="Aventor"></header>
<div id="meio"><div id="mapa"></div><div id="cred"><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> · <a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a></div><div id="lousa" hidden></div><button id="riscar" data-b="risca" hidden>${RISCA}<span></span></button><div id="dica" role="status" hidden></div><div id="carga"><span>${abre}</span></div></div>
<section id="painel"></section><div id="aviso" hidden></div>
<div id="busca" hidden><header><button id="bv"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><input id="q" autocomplete="off" enterkeyhint="search"></header><div id="res"></div></div></main>
<script id="cfg" type="application/json">${cfg}</script><script src="/rota-link/maplibre-gl.js"></script><script src="/rota-link/rota.js"></script><script src="/rota-link/tela.js"></script></body></html>`;
  return new Response(html, { status: r ? 200 : 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; worker-src blob:; child-src blob:; connect-src 'self' https://tiles.openfreemap.org https://valhalla1.openstreetmap.de https://photon.komoot.io ${rotas}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` } });
}
