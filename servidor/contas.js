/* AVENTOR – contas da versão de teste (19/12/2026, utilizador: "versão teste para uso gratuito por 1 mês a partir do
   cadastro, com login por e-mail e senha").
   A palavra-passe NUNCA chega ao servidor: o app envia h = PBKDF2-SHA256(palavra-passe, "aventor:" + e-mail, 100 000, 32 bytes)
   em hex; o servidor guarda SHA-256(sal aleatório + h). Assim o servidor gasta pouco CPU (plano grátis: 10 ms) e uma fuga
   da base não revela palavras-passe.
   Teste grátis: 30 dias (env.TESTE_DIAS) a contar do 1.º registo NESSE TELEMÓVEL (dev): uma conta nova no mesmo telemóvel
   não dá mais dias.
   Acesso vitalício (21/12): contas em VITALICIOS recebem ate = 0, que o app lê como "sem fim" (todas as versões).
   Acesso grátis até uma data (23/12): contas em GRATIS_ATE recebem esse fim, se for depois do que já tinham.
   Convite (22/12): registar com conv = código do convite de um amigo dá 30 dias completos a partir desse registo, uma vez por
   telemóvel, mesmo que o teste deste telemóvel já tenha começado ou acabado (ver convites.js). Nunca reduz o que a pessoa já tinha.
   Limite de aparelhos (22/12, utilizador): cada conta vale em 1 iPhone, 1 celular Android e 1 tablet Android ao mesmo tempo (o iPad, que
   ele não citou, tem lugar próprio). Entrar noutro aparelho do mesmo tipo faz sair o anterior: o app dele recebe 401 com motivo 'outro'.
   Nada se apaga (nem dados do aparelho nem cópia de segurança). Reinstalar no mesmo aparelho (mesmo dev) não conta como outro.
   Só vale para apps que dizem o tipo (v0.79 em diante): os antigos fechavam a navegação ao receber 401.
   tipo = 'iphone' | 'celular' | 'tablet' | 'ipad'
   POST /v1/conta/registar { email, h, dev, nome?, conv? }  -> { tok, ate, agora, email, conv: {nome}|null }   409 se o e-mail já existe
   POST /v1/conta/entrar   { email, h, dev, tipo? }  -> { tok, ate, agora, email, trocou }   trocou = outro aparelho saiu; 401 errado; 429 após 5 erros (15 min)
   POST /v1/conta/estado   { tok, tipo? }            -> { ate, agora, email, uso, valeu, promo }   401 sessão inválida; uso = convidado com a hora por contar; valeu = convites que já deram +30 dias;
        promo = até quando convidar dá +30 dias (ms; 0 = conta vitalícia, sem promoção). registar e entrar também o devolvem
   listas (24/12) = versão das listas de lugares só desta conta; registar, entrar e estado só a devolvem se a conta tiver listas (ver listas.js)
   POST /v1/conta/listas   { tok }                   -> { v, listas: [{ file, tipo, text }] }
   POST /v1/conta/sair     { tok }                   -> { ok }
   POST /v1/conta/apagar   { tok, h }                -> { ok }   (RGPD: apaga conta e sessões; o telemóvel mantém a data do teste)
   POST /v1/conta/admin    { segredo, email, acao: 'prolongar'|'apagar'|'ver', dias? }
        Só funciona se o dono puser a variável secreta ADMIN no Cloudflare (Configurações → Variáveis e segredos). */
import { versaoListas, abrirListas } from './listas.js';
import { usarConvite, direitoAte, falta1h, premios, fimPromo } from './convites.js';
const DIA = 86400000;
const CORREIO = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async t => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
const aleat = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const igual = (a, b) => { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const s = (x, n) => (typeof x === 'string' ? x.trim().slice(0, n) : '');

let pronto = false;
export async function tabelasContas(env) {
  if (pronto) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS conta (email TEXT PRIMARY KEY, nome TEXT, sal TEXT, hash TEXT, dev TEXT, criado INTEGER, ate INTEGER, ult INTEGER, falhas INTEGER DEFAULT 0, bloq INTEGER DEFAULT 0)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS disp (dev TEXT PRIMARY KEY, inicio INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS sessao (tok TEXT PRIMARY KEY, email TEXT, dev TEXT, t INTEGER)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS sessao_email ON sessao(email)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS vaga (email TEXT, tipo TEXT, dev TEXT, t INTEGER, PRIMARY KEY(email,tipo))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS fora (tok TEXT PRIMARY KEY, tipo TEXT, t INTEGER)')]);
  pronto = true;
}

const dias = env => { const d = parseInt(env.TESTE_DIAS || '30', 10); return d > 0 && d < 3650 ? d : 30; };
// Acesso vitalício: SHA-256(VIT_SAL + e-mail em minúsculas). O repositório é público: nunca escrever aqui o e-mail.
const VIT_SAL = 'f1a9ecb830f907998fe49fb2b8fed025';
const VITALICIOS = new Set(['259da1353d63e9c5c9d3f2d8efc70ad65b7d524b107a17e4df86a0a974f074b6', '82db1de3a2039e41db6380cfb8173b5008335077dcb5211b55b3014a726a0220', 'a4f8815c6d2ede6b2f7c64894e329133e30cda60c4a78564ea8b9195f8e9127e']);
// Acesso grátis até uma data: o mesmo hash -> fim em ms. Nunca encurta o que a conta já tem (ex.: dias ganhos por convite).
const GRATIS_ATE = new Map([['19f2a765e6304a475950e63e19bd41ec5857905edfa7bec0117611b98ccd670d', Date.UTC(2027, 11, 23, 23, 59, 59)]]);
const fimDe = async (email, ate) => { const k = await sha(VIT_SAL + email); return VITALICIOS.has(k) ? 0 : Math.max(ate, GRATIS_ATE.get(k) || 0); };
const listasDe = async email => { const v = versaoListas(await sha(VIT_SAL + email)); return v ? { listas: v } : {}; };
const promoDe = async (env, email, ate) => (ate === 0 ? 0 : (await fimPromo(env, email)) || 0);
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
  await env.DB.prepare('INSERT INTO sessao(tok,email,dev,t) VALUES(?1,?2,?3,?4)').bind(await sha(tok), email, dev, t).run();
  return { tok, trocou: (await ocupar(env, email, dev, tipo, t)) === 'trocou' };
}
async function acabou(env, tok) {   // porque é que a sessão deixou de valer
  const f = /^[0-9a-f]{64}$/.test(tok) ? await env.DB.prepare('SELECT tipo FROM fora WHERE tok=?1').bind(await sha(tok)).first() : null;
  return [f ? { erro: 'A conta foi aberta noutro aparelho.', motivo: 'outro', tipo: f.tipo } : { erro: 'Sessão terminada. Entre de novo.' }, 401];
}
async function quem(env, tok) {
  if (!/^[0-9a-f]{64}$/.test(tok || '')) return null;
  const r = await env.DB.prepare('SELECT s.email AS email, s.dev AS dev, s.t AS t, c.ate AS ate FROM sessao s JOIN conta c ON c.email=s.email WHERE s.tok=?1').bind(await sha(tok)).first();
  return r || null;
}
function ler(b) {
  const email = s(b.email, 254).toLowerCase(), h = s(b.h, 64), dev = s(b.dev, 64);
  if (!CORREIO.test(email)) return [null, 'E-mail inválido'];
  if (!/^[0-9a-f]{64}$/.test(h)) return [null, 'Palavra-passe inválida'];
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return [null, 'Telemóvel não identificado'];
  return [{ email, h, dev, tipo: s(b.tipo, 10) }, null];
}

async function registar(env, b) {
  const [d, e] = ler(b); if (e) return [{ erro: e }, 400];
  const ja = await env.DB.prepare('SELECT email FROM conta WHERE email=?1').bind(d.email).first();
  if (ja) return [{ erro: 'Este e-mail já tem conta. Use Entrar.' }, 409];
  const agora = Date.now();
  await env.DB.prepare('INSERT OR IGNORE INTO disp(dev,inicio) VALUES(?1,?2)').bind(d.dev, agora).run();
  const dp = await env.DB.prepare('SELECT inicio FROM disp WHERE dev=?1').bind(d.dev).first();
  const conv = b.conv ? await usarConvite(env, b.conv, d.dev) : null;
  const ate = await direitoAte(env, d.dev, dp ? dp.inicio : agora, dias(env), !!conv, agora), sal = aleat(16);
  await env.DB.prepare('INSERT INTO conta(email,nome,sal,hash,dev,criado,ate,ult) VALUES(?1,?2,?3,?4,?5,?6,?7,?6)').bind(d.email, s(b.nome, 80), sal, await sha(sal + d.h), d.dev, agora, ate).run();
  const fim = await fimDe(d.email, ate);
  return [{ tok: (await sessao(env, d.email, d.dev, d.tipo)).tok, ate: fim, agora, email: d.email, conv, promo: await promoDe(env, d.email, fim), ...(await listasDe(d.email)) }];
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
  const fim = await fimDe(d.email, c.ate);
  return [{ ...(await sessao(env, d.email, d.dev, d.tipo)), ate: fim, agora, email: d.email, promo: await promoDe(env, d.email, fim), ...(await listasDe(d.email)) }];
}

async function estado(env, b) {
  const tok = s(b.tok, 64), q = await quem(env, tok); if (!q) return acabou(env, tok);
  if ((await ocupar(env, q.email, q.dev, s(b.tipo, 10), q.t)) === 'saiu') return acabou(env, tok);
  const agora = Date.now();
  await env.DB.prepare('UPDATE conta SET ult=?2 WHERE email=?1').bind(q.email, agora).run();
  const fim = await fimDe(q.email, q.ate);
  return [{ ate: fim, agora, email: q.email, uso: await falta1h(env, q.dev), valeu: await premios(env, q.email, q.dev), promo: await promoDe(env, q.email, fim), ...(await listasDe(q.email)) }];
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
  await env.DB.batch([env.DB.prepare('DELETE FROM sessao WHERE email=?1').bind(q.email), env.DB.prepare('DELETE FROM vaga WHERE email=?1').bind(q.email), env.DB.prepare('DELETE FROM conta WHERE email=?1').bind(q.email)]);
  return [{ ok: true }];
}

async function admin(env, b) {
  if (!env.ADMIN || typeof env.ADMIN !== 'string' || env.ADMIN.length < 16) return [{ erro: 'admin desligado' }, 403];
  if (!igual(await sha(s(b.segredo, 200)), await sha(env.ADMIN))) return [{ erro: 'proibido' }, 403];
  const email = s(b.email, 254).toLowerCase(), c = await env.DB.prepare('SELECT email, nome, criado, ate, ult FROM conta WHERE email=?1').bind(email).first();
  if (!c) return [{ erro: 'sem conta' }, 404];
  if (b.acao === 'prolongar') { const n = Math.min(Math.max(parseInt(b.dias, 10) || 30, 1), 365), ate = Math.max(c.ate, Date.now()) + n * DIA; await env.DB.prepare('UPDATE conta SET ate=?2 WHERE email=?1').bind(email, ate).run(); return [{ ok: true, ate }]; }
  if (b.acao === 'apagar') { await env.DB.batch([env.DB.prepare('DELETE FROM sessao WHERE email=?1').bind(email), env.DB.prepare('DELETE FROM vaga WHERE email=?1').bind(email), env.DB.prepare('DELETE FROM conta WHERE email=?1').bind(email)]); return [{ ok: true }]; }
  return [c];
}

const ROTAS = { '/v1/conta/registar': registar, '/v1/conta/entrar': entrar, '/v1/conta/estado': estado, '/v1/conta/listas': listas, '/v1/conta/sair': sair, '/v1/conta/apagar': apagar, '/v1/conta/admin': admin };
export const rotaContas = p => ROTAS[p];
export async function tratarContas(fn, req, env) {
  if (req.method !== 'POST') return [{ erro: 'método não suportado' }, 405];
  const txt = await req.text(); if (txt.length > 4000) return [{ erro: 'demasiado grande' }, 413];
  let b; try { b = JSON.parse(txt); } catch (e) { return [{ erro: 'JSON inválido' }, 400]; }
  if (!b || typeof b !== 'object') return [{ erro: 'JSON inválido' }, 400];
  await tabelasContas(env);
  return await fn(env, b);
}
export async function limparContas(env) {
  await tabelasContas(env);
  await env.DB.prepare('DELETE FROM sessao WHERE t < ?1').bind(Date.now() - 180 * DIA).run();
  await env.DB.prepare('DELETE FROM fora WHERE t < ?1').bind(Date.now() - 180 * DIA).run();
}
