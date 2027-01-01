/* AVENTOR – contas com e-mail e palavra-passe (19/12/2026).
   Sem prazo nem pagamento (v49, 28/12/2026, utilizador: "o aplicativo vai ficar… gratuito, 100%, sem negócio de cobrança"): ate = 0 para
   todas as contas. Os apps instalados antes (até v0.104) leem ate = 0 como "sem fim": não contam dias nem bloqueiam, mesmo quem já tinha passado o prazo.
   A palavra-passe NUNCA chega ao servidor: o app envia h = PBKDF2-SHA256(palavra-passe, "aventor:" + e-mail, 100 000, 32 bytes)
   em hex; o servidor guarda SHA-256(sal aleatório + h). Assim o servidor gasta pouco CPU (plano grátis: 10 ms) e uma fuga
   da base não revela palavras-passe.
   Limite de aparelhos (22/12, utilizador): cada conta vale em 1 iPhone, 1 celular Android e 1 tablet Android ao mesmo tempo (o iPad, que
   ele não citou, tem lugar próprio). Entrar noutro aparelho do mesmo tipo faz sair o anterior: o app dele recebe 401 com motivo 'outro'.
   Nada se apaga (nem dados do aparelho nem cópia de segurança). Reinstalar no mesmo aparelho (mesmo dev) não conta como outro.
   Só vale para apps que dizem o tipo (v0.79 em diante): os antigos fechavam a navegação ao receber 401.
   tipo = 'iphone' | 'celular' | 'tablet' | 'ipad'
   POST /v1/conta/registar { email, h, dev, nome?, conv? }  -> { tok, ate, agora, email, conv: {nome}|null }   409 se o e-mail já existe
   POST /v1/conta/entrar   { email, h, dev, tipo? }  -> { tok, ate, agora, email, trocou }   trocou = outro aparelho saiu; 401 errado; 429 após 5 erros (15 min)
   POST /v1/conta/estado   { tok, tipo? }            -> { ate, agora, email, uso, valeu, promo }   401 sessão inválida.
        ate, uso, valeu e promo são sempre 0/false: só existem para os apps até v0.104, que contavam dias e prémios por convite
   listas (24/12) = versão das listas de lugares só desta conta; registar, entrar e estado só a devolvem se a conta tiver listas (ver listas.js)
   POST /v1/conta/listas   { tok }                   -> { v, listas: [{ file, tipo, text }] }
   POST /v1/conta/sair     { tok }                   -> { ok }
   POST /v1/conta/apagar   { tok, h }                -> { ok }   (RGPD: apaga conta e sessões)
   POST /v1/conta/uso e /v1/conta/painel/…: tempo de uso e painel do dono, ver painel.js
   POST /v1/conta/admin    { segredo, email, acao: 'apagar'|'ver' }
        Só funciona se o dono puser a variável secreta ADMIN no Cloudflare (Configurações → Variáveis e segredos). */
import { versaoListas, abrirListas } from './listas.js';
import { usarConvite, tabelasConvites } from './convites.js';
import { ROTAS_PAINEL, tabelasPainel, instalou, apagarPainel } from './painel.js';
const DIA = 86400000;
const CORREIO = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
export const sha = async t => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
export const aleat = n => hex(crypto.getRandomValues(new Uint8Array(n)));
export const igual = (a, b) => { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const s = (x, n) => (typeof x === 'string' ? x.trim().slice(0, n) : '');

let pronto = false;
export async function tabelasContas(env) {
  if (pronto) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS conta (email TEXT PRIMARY KEY, nome TEXT, sal TEXT, hash TEXT, dev TEXT, criado INTEGER, ate INTEGER, ult INTEGER, falhas INTEGER DEFAULT 0, bloq INTEGER DEFAULT 0)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS sessao (tok TEXT PRIMARY KEY, email TEXT, dev TEXT, t INTEGER)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS sessao_email ON sessao(email)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS vaga (email TEXT, tipo TEXT, dev TEXT, t INTEGER, PRIMARY KEY(email,tipo))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS fora (tok TEXT PRIMARY KEY, tipo TEXT, t INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS aceite (email TEXT, v TEXT, t INTEGER, PRIMARY KEY(email,v))')]);
  pronto = true;
}

// Sal do hash dos e-mails em listas.js. O repositório é público: nunca escrever aqui um e-mail.
export const VIT_SAL = 'f1a9ecb830f907998fe49fb2b8fed025';
const LIVRE = { ate: 0, uso: false, valeu: 0, promo: 0 };   // sem prazo nem prémios (ver o topo)
const listasDe = async email => { const v = versaoListas(await sha(VIT_SAL + email)); return v ? { listas: v } : {}; };
const TIPOS = ['iphone', 'celular', 'tablet', 'ipad'];
const tirar = (env, email, dev, tipo) => [
  env.DB.prepare('INSERT OR REPLACE INTO fora(tok,tipo,t) SELECT tok, ?3, ?4 FROM sessao WHERE email=?1 AND dev=?2').bind(email, dev, tipo, Date.now()),
  env.DB.prepare('DELETE FROM sessao WHERE email=?1 AND dev=?2').bind(email, dev)];
/* Um lugar por tipo e conta: fica quem entrou por último. Devolve 'saiu' (este aparelho perdeu o lugar), 'trocou' (outro saiu) ou ''. */
async function ocupar(env, email, dev, tipo, t) {
  if (!TIPOS.includes(tipo)) return '';
  const v = await env.DB.prepare('SELECT dev, t FROM vaga WHERE email=?1 AND tipo=?2').bind(email, tipo).first();
  if (v && v.dev === dev && v.t >= t) return '';
  if (v && v.dev !== dev && v.t > t) { await env.DB.batch(tirar(env, email, dev, tipo)); return 'saiu'; }
  const outro = v && v.dev !== dev ? tirar(env, email, v.dev, tipo) : [];
  const r = await env.DB.batch([...outro,
    env.DB.prepare('DELETE FROM vaga WHERE email=?1 AND dev=?2').bind(email, dev),
    env.DB.prepare('INSERT OR REPLACE INTO vaga(email,tipo,dev,t) VALUES(?1,?2,?3,?4)').bind(email, tipo, dev, t)]);
  return outro.length && r[1].meta.changes > 0 ? 'trocou' : '';
}
async function sessao(env, email, dev, tipo) {
  const tok = aleat(32), t = Date.now();
  await instalou(env, dev);   // v57: aparelhos novos, ver painel.js
  await env.DB.prepare('INSERT INTO sessao(tok,email,dev,t) VALUES(?1,?2,?3,?4)').bind(await sha(tok), email, dev, t).run();
  return { tok, trocou: (await ocupar(env, email, dev, tipo, t)) === 'trocou' };
}
async function acabou(env, tok) {   // porque é que a sessão deixou de valer
  const f = /^[0-9a-f]{64}$/.test(tok) ? await env.DB.prepare('SELECT tipo FROM fora WHERE tok=?1').bind(await sha(tok)).first() : null;
  return [f ? { erro: 'A conta foi aberta noutro aparelho.', motivo: 'outro', tipo: f.tipo } : { erro: 'Sessão terminada. Entre de novo.' }, 401];
}
export async function quem(env, tok) {
  if (!/^[0-9a-f]{64}$/.test(tok || '')) return null;
  const r = await env.DB.prepare('SELECT s.email AS email, s.dev AS dev, s.t AS t FROM sessao s JOIN conta c ON c.email=s.email WHERE s.tok=?1').bind(await sha(tok)).first();
  return r || null;
}
function ler(b) {
  const email = s(b.email, 254).toLowerCase(), h = s(b.h, 64), dev = s(b.dev, 64);
  if (!CORREIO.test(email)) return [null, 'E-mail inválido'];
  if (!/^[0-9a-f]{64}$/.test(h)) return [null, 'Palavra-passe inválida'];
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return [null, 'Telemóvel não identificado'];
  return [{ email, h, dev, tipo: s(b.tipo, 10) }, null];
}

/* v52 (28/12): prova do aceite dos Termos: e-mail, versão (data) e hora. Só acrescenta; sai com a conta. */
const VERSAO = /^20\d\d-\d\d-\d\d$/;
async function aceitou(env, email, v) { if (VERSAO.test(v || '')) await env.DB.prepare('INSERT OR IGNORE INTO aceite(email,v,t) VALUES(?1,?2,?3)').bind(email, v, Date.now()).run(); }
async function aceiteDe(env, email) { const r = await env.DB.prepare('SELECT v FROM aceite WHERE email=?1 ORDER BY v DESC LIMIT 1').bind(email).first(); return r ? r.v : ''; }
async function aceite(env, b) {
  const q = await quem(env, s(b.tok, 64)); if (!q) return [{ erro: 'Sessão terminada. Entre de novo.' }, 401];
  if (!VERSAO.test(b.v || '')) return [{ erro: 'versão inválida' }, 400];
  await aceitou(env, q.email, b.v); return [{ ok: true }];
}

async function registar(env, b) {
  const [d, e] = ler(b); if (e) return [{ erro: e }, 400];
  const ja = await env.DB.prepare('SELECT email FROM conta WHERE email=?1').bind(d.email).first();
  if (ja) return [{ erro: 'Este e-mail já tem conta. Use Entrar.' }, 409];
  const agora = Date.now();
  const conv = b.conv ? await usarConvite(env, b.conv, d.dev) : null;
  const sal = aleat(16);
  await env.DB.prepare('INSERT INTO conta(email,nome,sal,hash,dev,criado,ate,ult) VALUES(?1,?2,?3,?4,?5,?6,?7,?6)').bind(d.email, s(b.nome, 80), sal, await sha(sal + d.h), d.dev, agora, 0).run();
  await aceitou(env, d.email, b.aceite);
  return [{ tok: (await sessao(env, d.email, d.dev, d.tipo)).tok, ...LIVRE, agora, email: d.email, conv, aceite: await aceiteDe(env, d.email), ...(await listasDe(d.email)) }];
}

async function entrar(env, b) {
  const [d, e] = ler(b); if (e) return [{ erro: e }, 400];
  const c = await env.DB.prepare('SELECT * FROM conta WHERE email=?1').bind(d.email).first(), agora = Date.now();
  if (!c) return [{ erro: 'E-mail ou palavra-passe errados' }, 401];
  if (c.bloq > agora) return [{ erro: 'Muitas tentativas. Tente de novo daqui a 15 minutos.' }, 429];
  if (!igual(await sha(c.sal + d.h), c.hash)) {
    const f = (c.falhas || 0) + 1;
    await env.DB.prepare('UPDATE conta SET falhas=?2, bloq=?3 WHERE email=?1').bind(d.email, f >= 5 ? 0 : f, f >= 5 ? agora + 15 * 60000 : 0).run();
    return [{ erro: 'E-mail ou palavra-passe errados' }, 401];
  }
  await env.DB.prepare('UPDATE conta SET falhas=0, bloq=0, ult=?2 WHERE email=?1').bind(d.email, agora).run();
  return [{ ...(await sessao(env, d.email, d.dev, d.tipo)), ...LIVRE, agora, email: d.email, aceite: await aceiteDe(env, d.email), ...(await listasDe(d.email)) }];
}

async function estado(env, b) {
  const tok = s(b.tok, 64), q = await quem(env, tok); if (!q) return acabou(env, tok);
  if ((await ocupar(env, q.email, q.dev, s(b.tipo, 10), q.t)) === 'saiu') return acabou(env, tok);
  const agora = Date.now();
  await env.DB.prepare('UPDATE conta SET ult=?2 WHERE email=?1').bind(q.email, agora).run();
  return [{ ...LIVRE, agora, email: q.email, aceite: await aceiteDe(env, q.email), ...(await listasDe(q.email)) }];
}

async function listas(env, b) {
  const q = await quem(env, s(b.tok, 64)); if (!q) return [{ erro: 'Sessão terminada. Entre de novo.' }, 401];
  return [await abrirListas(await sha(VIT_SAL + q.email), VIT_SAL, q.email)];
}

async function sair(env, b) { const t = s(b.tok, 64); const q = await quem(env, t); if (q) await env.DB.batch([env.DB.prepare('DELETE FROM sessao WHERE tok=?1').bind(await sha(t)), env.DB.prepare('DELETE FROM vaga WHERE email=?1 AND dev=?2').bind(q.email, q.dev)]); return [{ ok: true }]; }

async function apagar(env, b) {
  const q = await quem(env, s(b.tok, 64)); if (!q) return [{ erro: 'Sessão terminada. Entre de novo.' }, 401];
  const c = await env.DB.prepare('SELECT sal, hash FROM conta WHERE email=?1').bind(q.email).first();
  if (!c || !igual(await sha(c.sal + s(b.h, 64)), c.hash)) return [{ erro: 'Palavra-passe errada' }, 401];
  await tabelasConvites(env);   // o convite guarda nome e e-mail: sai com a conta
  await env.DB.batch([env.DB.prepare('DELETE FROM sessao WHERE email=?1').bind(q.email), env.DB.prepare('DELETE FROM vaga WHERE email=?1').bind(q.email), env.DB.prepare('DELETE FROM conta WHERE email=?1').bind(q.email), env.DB.prepare('DELETE FROM convite WHERE email=?1').bind(q.email), env.DB.prepare('DELETE FROM aceite WHERE email=?1').bind(q.email), ...apagarPainel(env, q.email)]);
  return [{ ok: true }];
}

async function admin(env, b) {
  if (!env.ADMIN || typeof env.ADMIN !== 'string' || env.ADMIN.length < 16) return [{ erro: 'admin desligado' }, 403];
  if (!igual(await sha(s(b.segredo, 200)), await sha(env.ADMIN))) return [{ erro: 'proibido' }, 403];
  const email = s(b.email, 254).toLowerCase(), c = await env.DB.prepare('SELECT email, nome, criado, ult FROM conta WHERE email=?1').bind(email).first();
  if (!c) return [{ erro: 'sem conta' }, 404];
  if (b.acao === 'apagar') { await tabelasConvites(env); await env.DB.batch([env.DB.prepare('DELETE FROM sessao WHERE email=?1').bind(email), env.DB.prepare('DELETE FROM vaga WHERE email=?1').bind(email), env.DB.prepare('DELETE FROM conta WHERE email=?1').bind(email), env.DB.prepare('DELETE FROM convite WHERE email=?1').bind(email), env.DB.prepare('DELETE FROM aceite WHERE email=?1').bind(email), ...apagarPainel(env, email)]); return [{ ok: true }]; }
  return [c];
}

const ROTAS = { '/v1/conta/registar': registar, '/v1/conta/entrar': entrar, '/v1/conta/estado': estado, '/v1/conta/listas': listas, '/v1/conta/sair': sair, '/v1/conta/aceite': aceite, '/v1/conta/apagar': apagar, '/v1/conta/admin': admin };
export const rotaContas = p => ROTAS[p] || ROTAS_PAINEL[p];
export async function tratarContas(fn, req, env) {
  if (req.method !== 'POST') return [{ erro: 'método não suportado' }, 405];
  const txt = await req.text(); if (txt.length > 4000) return [{ erro: 'demasiado grande' }, 413];
  let b; try { b = JSON.parse(txt); } catch (e) { return [{ erro: 'JSON inválido' }, 400]; }
  if (!b || typeof b !== 'object') return [{ erro: 'JSON inválido' }, 400];
  await tabelasContas(env); await tabelasPainel(env);
  return await fn(env, b);
}
export async function limparContas(env) {
  await tabelasContas(env);
  await env.DB.prepare('DELETE FROM sessao WHERE t < ?1').bind(Date.now() - 180 * DIA).run();
  await env.DB.prepare('DELETE FROM fora WHERE t < ?1').bind(Date.now() - 180 * DIA).run();
}
