/* AVENTOR – Amigos, chat e mural de riscos (fase 2b, 19/12/2026). Mesmo Worker + D1, plano grátis.
   Sem palavra-passe: cada telemóvel cria sozinho { dev, chave } (chave aleatória, 32+ caracteres) e guarda-a.
   O servidor só guarda o SHA-256 da chave. Todos os pedidos são POST com JSON que inclui dev e chave.

   POST /v1/amigos/perfil   { dev, chave, nick, nome, cor, vis, aniv? } -> { ok, nick, aniv }   (1.º pedido regista o telemóvel; 409 se o @apelido já existe)
        vis = 'invisivel' | 'amigos' | 'todos'
        aniv (v53, 29/12) = 'MM-DD' do aniversário, sem ano; '' apaga; sem o campo fica como estava. v54: os amigos aceites recebem só `faltam` (0 a 30 dias), nunca a data; o sync leva hoje:'AAAA-MM-DD' (dia do telemóvel)
   POST /v1/amigos/sync     { dev, chave, ll?, mov?, vel?, off?, desde?, msgs?:[{para,t}] }
        -> { amigos:[{nick,nome,cor,ll|null,mov,vel,at}], pedidos:[{nick,nome,out}], msgs:[{id,de,t,at}], agora }
        Partilha mútua: só recebe a posição de um amigo se ele não estiver invisível E você também não.
        Guarda só a última posição (sem histórico). msgs: até 20 por pedido, 500 caracteres cada, só para amigos.
   POST /v1/amigos/pedido   { dev, chave, nick }                         -> { ok, estado:'pedido'|'amigos' }
   POST /v1/amigos/responder{ dev, chave, nick, aceitar }                -> { ok }
   POST /v1/amigos/remover  { dev, chave, nick }                         -> { ok }   (também cancela pedidos)
   POST /v1/amigos/procurar { dev, chave, nick?, ll? }                   -> { r:[{nick,nome,km?}] }
        nick: procura exata na rede; ll: motoristas "Visível para todos" a menos de 50 km (distância arredondada, nunca a posição).
   POST /v1/amigos/midia    { dev, chave, para, tipo:'voz'|'foto'|'pdf', nome?, dur?, dados:"data:…;base64,…" } -> { ok, id }   (áudio até 2 min / foto; máx. ~500 KB)
   POST /v1/amigos/midia/ler{ dev, chave, id }                           -> { tipo, dur, dados }   (só o destinatário)
        No sync a mensagem vem com m:'voz'|'foto' e dur. Apaga-se 1 dia depois de ouvida/vista, ou 14 dias se nunca aberta.
   POST /v1/amigos/foto     { dev, chave, dados }                        -> { ok, v }   (v27: foto de perfil, JPEG pequeno ≤16 000 caracteres; dados:'' apaga)
   POST /v1/amigos/foto/ler { dev, chave, nick }                         -> { v, dados }   (só amigos aceites). No sync cada amigo traz foto:v (0 = sem foto)
   POST /v1/amigos/juntar   { dev, chave, com:{dev,chave} }              -> { ok, eu, de, foto, ult }   (v58, 02/01/2027, Júlio: um @apelido por conta)
        Os dois são da mesma pessoa (só quem tem as duas chaves o pode pedir). dev passa a ser mais um aparelho de com: amizades, pedidos e mensagens passam para
        com, sem pedir nada aos amigos. O @apelido antigo fica reservado e leva ao novo. A chave antiga continua a entrar, agora como com.
   No sync: eu:{nick,vis,cor,off,offT} = o que vale para todos os aparelhos; amigos[].era = @apelidos antigos desse amigo (só para quem já os conhecia).
   ap (em todos) = aparelho/app que pede; offT = hora em que escolheu ficar on-line ou off-line: vale a escolha mais recente, em qualquer aparelho.
   410 = a conta foi apagada noutro aparelho da mesma pessoa.
   POST /v1/amigos/apagar   { dev, chave }                               -> { ok }   (apaga conta, amizades e mensagens: RGPD)
   POST /v1/riscos          { dev, chave, tipo, txt, area, ll }          -> { ok, id }
   POST /v1/riscos/ver      { dev, chave, ll }                           -> { r:[{id,tipo,txt,area,at,by,util,meu}] } (raio ~100 km, 7 dias)
   POST /v1/riscos/util     { dev, chave, id }  /  /v1/riscos/denunciar  -> { ok }   (3 denúncias escondem o aviso)
   Mensagens entregues apagam-se ao fim de 30 dias; não entregues ao fim de 60. Riscos expiram em 7 dias. */

const VIS = new Set(['invisivel', 'amigos', 'todos']);
const RTIPOS = new Set(['Furto de carga', 'Pessoas a tentar entrar no camião', 'Parque inseguro', 'Assalto', 'Estrada perigosa', 'Outro']);
const DIA = 86400000, VIVO = 6 * 60000;   // sem sinal há mais de 6 min (o app envia de 3 em 3) já não está a conduzir "ao vivo"
const s = (x, n) => (typeof x === 'string' ? x.trim().slice(0, n) : '');
const okLL = ll => Array.isArray(ll) && ll.length === 2 && isFinite(ll[0]) && isFinite(ll[1]) && Math.abs(ll[0]) <= 180 && Math.abs(ll[1]) <= 90;
const nickOk = n => /^[a-z0-9._]{3,24}$/.test(n);
export const normNick = n => s(n, 30).replace(/^@/, '').toLowerCase();
// formas possíveis do que a pessoa escreveu (acentos, espaços, link colado); as versões até 0.73 registavam sem as letras acentuadas
const formas = x => { let t = s(x, 200); const m = /\/(?:a|amigo)\/([^/?#\s]+)/.exec(t); if (m) { try { t = decodeURIComponent(m[1]); } catch (e) { t = m[1]; } }
  t = t.toLowerCase(); return [...new Set([t.normalize('NFD').replace(/[^a-z0-9._]/g, '').slice(0, 24), t.normalize('NFC').replace(/[^a-z0-9._]/g, '').slice(0, 24)])].filter(nickOk); };
const km = (a, b) => { const R = 6371, r = Math.PI / 180, dl = (b[1] - a[1]) * r, dn = (b[0] - a[0]) * r; const h = Math.sin(dl / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };

async function sha(t) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join(''); }

let pronto = false;
export async function tabelasAmigos(env) {
  if (pronto) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS us (dev TEXT PRIMARY KEY, hash TEXT NOT NULL, nick TEXT UNIQUE, nome TEXT, cor TEXT, vis TEXT DEFAULT \'invisivel\', la REAL, lo REAL, mov INTEGER, vel INTEGER, pt INTEGER, t INTEGER)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS us_pos ON us(vis, la)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS am (a TEXT NOT NULL, b TEXT NOT NULL, estado TEXT NOT NULL, t INTEGER, PRIMARY KEY (a, b))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS am_b ON am(b, estado)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS msg (id INTEGER PRIMARY KEY AUTOINCREMENT, de TEXT, para TEXT, t TEXT, at INTEGER, ent INTEGER)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS msg_para ON msg(para, id)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS midia (id INTEGER PRIMARY KEY, de TEXT, para TEXT, tipo TEXT, dur INTEGER, dados TEXT, at INTEGER, lida INTEGER)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS midia_de ON midia(de, at)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS risco (id INTEGER PRIMARY KEY AUTOINCREMENT, dev TEXT, tipo TEXT, txt TEXT, area TEXT, la REAL, lo REAL, at INTEGER, util INTEGER DEFAULT 0, denun INTEGER DEFAULT 0)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS risco_pos ON risco(la, at)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS fotos (dev TEXT PRIMARY KEY, v INTEGER, dados TEXT)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS rvoto (id INTEGER, dev TEXT, k TEXT, PRIMARY KEY (id, dev, k))')]);
  // v33: c = código da mensagem posto pelo app (não duplica quando a resposta se perde; serve para dizer "entregue")
  try { await env.DB.prepare('ALTER TABLE msg ADD COLUMN c TEXT').run(); } catch (e) { }
  try { await env.DB.prepare('ALTER TABLE us ADD COLUMN aniv TEXT').run(); } catch (e) { }   // v53: 'MM-DD'
  for (const c of ['uniu TEXT', 'off INTEGER', 'offt INTEGER']) try { await env.DB.prepare('ALTER TABLE us ADD COLUMN ' + c).run(); } catch (e) { }   // v58: uniu = a identidade a que este aparelho pertence
  await env.DB.batch([
    env.DB.prepare('CREATE INDEX IF NOT EXISTS us_uniu ON us(uniu) WHERE uniu IS NOT NULL'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS era (am TEXT NOT NULL, novo TEXT NOT NULL, nick TEXT NOT NULL, PRIMARY KEY (am, novo, nick))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS apagou (dev TEXT PRIMARY KEY, t INTEGER)')]);
  await env.DB.prepare('CREATE INDEX IF NOT EXISTS msg_c ON msg(de, c) WHERE c IS NOT NULL').run();
  pronto = true;
}
const cod = c => (typeof c === 'string' && /^[A-Za-z0-9_-]{6,20}$/.test(c) ? c : null);
/* acorda já o app destes telemóveis, se estiverem ligados; nunca atrasa nem estraga o pedido */
const acorda = async (env, devs) => { const l = [...new Set(devs)].filter(Boolean); if (l.length && env.TOQUE) await Promise.race([Promise.allSettled(l.map(d => env.TOQUE.get(env.TOQUE.idFromName(d)).acorda())), new Promise(r => setTimeout(r, 1500))]); };

/* identifica o telemóvel; regista-o no 1.º pedido de /perfil */
export async function quem(env, b, registar) {
  const dev = s(b.dev, 64), chave = s(b.chave, 128);
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(dev) || chave.length < 32) return null;
  const h = await sha(dev + ':' + chave);
  const u = await env.DB.prepare('SELECT * FROM us WHERE dev=?1').bind(dev).first();
  if (u && u.hash === h && u.uniu) { const p = await env.DB.prepare('SELECT * FROM us WHERE dev=?1').bind(u.uniu).first(); return p ? { ...p, app: dev } : null; }   // v58: outro aparelho da mesma pessoa
  if (u) return u.hash === h ? { ...u, app: dev } : null;
  if (!registar || await foiApagada(env, dev)) return null;
  await env.DB.prepare('INSERT INTO us(dev,hash,vis,t) VALUES(?1,?2,\'invisivel\',?3) ON CONFLICT(dev) DO NOTHING').bind(dev, h, Date.now()).run();   // dois 1.os pedidos ao mesmo tempo
  const n = await env.DB.prepare('SELECT * FROM us WHERE dev=?1').bind(dev).first();
  return n && n.hash === h ? { ...n, app: dev } : null;
}
const foiApagada = (env, dev) => env.DB.prepare('SELECT 1 AS x FROM apagou WHERE dev=?1').bind(s(dev, 64)).first();
const porNick = (env, n) => env.DB.prepare('SELECT u.dev,u.nick,u.nome,u.cor,u.vis,u.la,u.lo,u.mov,u.vel,u.pt FROM us n JOIN us u ON u.dev=COALESCE(n.uniu,n.dev) WHERE n.nick=?1').bind(n).first();   // um @apelido antigo leva ao atual
export const offT = b => (Number.isFinite(b.offT) && b.offT > 0 ? Math.min(Math.floor(b.offT), Date.now()) : 0);
/* v58: on-line/off-line vale para a pessoa: ganha a escolha mais recente (empate: fica a guardada). Um app antigo não manda a hora: pode esconder-se, mas não passa por cima de um off-line escolhido noutro aparelho. Devolve se está off-line */
export async function decideOff(env, u, b) {
  const t = offT(b); if (!t) return !!b.off || !!u.off; if (t <= (u.offt || 0)) return !!u.off;
  await env.DB.prepare('UPDATE us SET off=?2, offt=?3 WHERE dev=?1').bind(u.dev, b.off ? 1 : 0, t).run(); u.off = b.off ? 1 : 0; u.offt = t;
  return !!b.off;
}

// 1.º o apelido exato; depois sem ligar a pontos nem _ ("samuca_df" = "samucadf"), só se houver um único
const achar = async (env, x) => { const f = formas(x); for (const n of f) { const o = await porNick(env, n); if (o) return o; }
  for (const n of f) { const k = n.replace(/[._]/g, ''); if (k.length < 3) continue;
    const r = (await env.DB.prepare('SELECT dev,nick,nome,cor,vis,la,lo,mov,vel,pt FROM us WHERE replace(replace(nick,\'.\',\'\'),\'_\',\'\')=?1 AND uniu IS NULL LIMIT 2').bind(k).all()).results || []; if (r.length === 1) return r[0]; }
  return null; };

async function perfil(env, b, u) {
  const nick = normNick(b.nick); if (!nickOk(nick)) return [{ erro: '@apelido: 3-24 letras minúsculas, números, ponto ou _' }, 400];
  const velho = u.app !== u.dev && !b.ap;   // app antigo noutro aparelho: aprende o @apelido novo (409 com meu), mas não mexe em quem vê a pessoa
  const vis = VIS.has(b.vis) && !velho ? b.vis : (u.vis || 'invisivel');
  const nome = /^@/.test(s(b.nome, 40)) && u.nome && !/^@/.test(u.nome) ? u.nome : s(b.nome, 40) || nick;   // aparelho onde falta o nome não apaga o que já há
  const aniv = b.aniv === '' ? null : /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(b.aniv) ? b.aniv : u.aniv || null;
  const outro = await porNick(env, nick); if (outro && outro.dev !== u.dev) return [{ erro: '@apelido já existe', nick, meu: u.nick || undefined }, 409];   // meu = o que este telemóvel já tem
  try { await env.DB.prepare('UPDATE us SET nick=?2, nome=?3, cor=?4, vis=?5, t=?6, aniv=?7 WHERE dev=?1').bind(u.dev, nick, nome, /^#[0-9a-fA-F]{6}$/.test(b.cor) ? b.cor : '#2f8fe8', vis, Date.now(), aniv).run(); }
  catch (e) { if (/UNIQUE/i.test(String(e && e.message))) return [{ erro: '@apelido já existe', nick, meu: u.nick || undefined }, 409]; throw e; }   // dois telemóveis a pedir o mesmo nome no mesmo instante
  if (vis === 'invisivel') await env.DB.prepare('UPDATE us SET la=NULL, lo=NULL WHERE dev=?1').bind(u.dev).run();
  return [{ ok: true, nick, vis, aniv: aniv || '' }];
}

// v54: aniversário dos amigos. O dia é o do telemóvel que pergunta (fuso), aceite só se estiver a 1 dia do nosso
function diaLocal(x, agora) { const h = Math.floor(agora / 864e5) * 864e5, t = /^\d{4}-\d\d-\d\d$/.test(x || '') ? Date.parse(x + 'T00:00:00Z') : NaN; return Math.abs(t - h) <= 864e5 ? t : h; }
export function diasPara(aniv, h) {   // 0 a 30, ou undefined (não vai na resposta)
  if (!aniv) return undefined; const [m, d] = aniv.split('-').map(Number), a = new Date(h).getUTCFullYear();
  const no = y => Date.UTC(y, m - 1, m === 2 && d === 29 && new Date(Date.UTC(y, 1, 29)).getUTCMonth() !== 1 ? 28 : d);
  const n = Math.round(((no(a) < h ? no(a + 1) : no(a)) - h) / 864e5); return n <= 30 ? n : undefined;
}

async function sync(env, b, u) {
  const agora = Date.now(), st = []; b.off = await decideOff(env, u, b);
  if (b.off) { if (u.pt != null || u.la != null) st.push(env.DB.prepare('UPDATE us SET la=NULL, lo=NULL, mov=0, vel=0, pt=NULL WHERE dev=?1').bind(u.dev)); }   // v24: escolheu ficar off-line: apaga a última posição e a hora
  else if (u.vis !== 'invisivel' && okLL(b.ll)) st.push(env.DB.prepare('UPDATE us SET la=?2, lo=?3, mov=?4, vel=?5, pt=?6 WHERE dev=?1').bind(u.dev, +(+b.ll[1]).toFixed(5), +(+b.ll[0]).toFixed(5), b.mov ? 1 : 0, Math.max(0, Math.min(200, Math.round(+b.vel || 0))), agora));
  // amigos (os dois lados 'amigos')
  const am = (await env.DB.prepare('SELECT u.dev,u.nick,u.nome,u.cor,u.vis,u.la,u.lo,u.mov,u.vel,u.pt,u.aniv,f.v AS foto FROM am JOIN us u ON u.dev=am.b LEFT JOIN fotos f ON f.dev=u.dev WHERE am.a=?1 AND am.estado=\'amigos\'').bind(u.dev).all()).results || [];
  const devs = new Map(am.map(f => [f.nick, f.dev])), era = {};
  for (const e of (await env.DB.prepare('SELECT novo,nick FROM era WHERE am=?1').bind(u.dev).all()).results || []) { (era[e.novo] = era[e.novo] || []).push(e.nick); if (!devs.has(e.nick) && am.some(f => f.dev === e.novo)) devs.set(e.nick, e.novo); }
  // mensagens a enviar
  const msgs = Array.isArray(b.msgs) ? b.msgs.slice(0, 20) : [], nao = [];   // nao = mensagens recusadas: já não são amigos
  for (const m of msgs) { const para = devs.get(normNick(m && m.para)), t = s(m && m.t, 500); if (!para && t) nao.push(normNick(m.para)); if (para && t) { const c = cod(m.c); st.push(c ? env.DB.prepare('INSERT INTO msg(de,para,t,at,c) SELECT ?1,?2,?3,?4,?5 WHERE NOT EXISTS (SELECT 1 FROM msg WHERE de=?1 AND c=?5)').bind(u.dev, para, t, agora, c) : env.DB.prepare('INSERT INTO msg(de,para,t,at) VALUES(?1,?2,?3,?4)').bind(u.dev, para, t, agora)); } }
  if (st.length) await env.DB.batch(st);
  // v33: qualquer mensagem (antes só o SOS, v31) acorda já o app do amigo se estiver ligado, em vez de esperar pela sincronização dele
  await acorda(env, msgs.filter(m => s(m && m.t, 500)).map(m => devs.get(normNick(m.para))));
  const euVisivel = u.vis !== 'invisivel', hoje = diaLocal(b.hoje, agora);
  const amigos = am.map(f => ({ nick: f.nick, nome: f.nome, cor: f.cor, ll: (euVisivel && f.vis !== 'invisivel' && f.la != null && agora - f.pt < DIA) ? [f.lo, f.la] : null, mov: !!f.mov && agora - f.pt < VIVO, vel: agora - f.pt < VIVO ? f.vel || 0 : 0, at: f.pt || 0, foto: f.foto || 0, era: era[f.dev], faltam: diasPara(f.aniv, hoje) }));   // v54: nunca a data; só a contagem, nos 30 dias antes
  const pr = (await env.DB.prepare('SELECT am.a AS x, am.b AS y, u1.nick AS n1, u1.nome AS m1, u2.nick AS n2, u2.nome AS m2 FROM am JOIN us u1 ON u1.dev=am.a JOIN us u2 ON u2.dev=am.b WHERE am.estado=\'pedido\' AND (am.a=?1 OR am.b=?1)').bind(u.dev).all()).results || [];
  const pedidos = pr.map(p => p.x === u.dev ? { nick: p.n2, nome: p.m2, out: true } : { nick: p.n1, nome: p.m1, out: false });
  const desde = Math.max(0, Math.floor(+b.desde || 0));
  const mr = (await env.DB.prepare('SELECT m.id,u.nick AS de,m.de AS dv,m.c,m.ent,m.t,m.at,x.tipo AS m,x.dur FROM msg m JOIN us u ON u.dev=m.de LEFT JOIN midia x ON x.id=m.id WHERE m.para=?1 AND m.id>?2 ORDER BY m.id LIMIT 200').bind(u.dev, desde).all()).results || [];
  if (mr.length) await env.DB.prepare('UPDATE msg SET ent=?3 WHERE para=?1 AND id<=?2 AND ent IS NULL').bind(u.dev, mr[mr.length - 1].id, agora).run();
  await acorda(env, mr.filter(m => m.c && !m.ent).map(m => m.dv));   // quem enviou fica logo a saber que foi entregue
  const ver = (Array.isArray(b.ver) ? b.ver : []).map(cod).filter(Boolean).slice(0, 40);
  const ent = ver.length ? ((await env.DB.prepare('SELECT c FROM msg WHERE de=?1 AND ent IS NOT NULL AND c IN (' + ver.map((_, i) => '?' + (i + 2)).join() + ')').bind(u.dev, ...ver).all()).results || []).map(x => x.c) : [];
  return [{ amigos, pedidos, msgs: mr.map(({ dv, c, ent, ...m }) => m), agora, nao: [...new Set(nao)], ent, avisa: env.TOQUE ? 1 : 0, eu: eu(u) }];
}

const eu = u => ({ nick: u.nick, vis: u.vis || 'invisivel', cor: u.cor, off: u.off ? 1 : 0, offT: u.offt || 0 });
/* v58 (02/01/2027, Júlio: "manter o mesmo apelido com a mesma conta, mesmo que o aparelho seja diferente" e "juntar todos os amigos"): u passa a ser mais um aparelho de o */
async function juntar(env, b, u) {
  const o = await quem(env, b.com || {}, false); if (!o) return [{ erro: 'outra identidade não reconhecida' }, 403];
  const fim = async (ja, ult) => [{ ok: true, ja, eu: eu(o), de: ja ? '' : u.nick || '', ult, foto: (await env.DB.prepare('SELECT 1 AS x FROM fotos WHERE dev=?1').bind(o.dev).first()) ? 1 : 0 }];
  const lida = (await env.DB.prepare('SELECT MAX(id) AS n FROM msg WHERE para=?1 AND ent IS NOT NULL').bind(o.dev).first()).n || 0;   // o que os outros aparelhos já receberam não volta como novo neste
  if (o.dev === u.dev) return fim(true, lida);
  if (!o.nick) return [{ erro: 'escolha primeiro o seu @apelido' }, 400];
  if (!o.offt) {   // ainda sem escolha com hora: fica como os amigos a veem agora
    const on = o.pt || await env.DB.prepare('SELECT 1 AS x FROM ligado WHERE dev=?1').bind(o.dev).first().catch(() => null);
    o.off = on ? 0 : 1; o.offt = 1; await env.DB.prepare('UPDATE us SET off=?2, offt=1 WHERE dev=?1').bind(o.dev, o.off).run();
  }
  const v = u.dev, n = o.dev, q = (t, ...x) => env.DB.prepare(t).bind(...x), muda = (a, c) => q(`INSERT INTO am(a,b,estado,t) SELECT ${a},estado,t FROM am WHERE ${c}=?1 AND a<>?2 AND b<>?2 ON CONFLICT(a,b) DO UPDATE SET estado='amigos' WHERE excluded.estado='amigos'`, v, n);
  await env.DB.batch([
    q("INSERT INTO era(am,novo,nick) SELECT b,?2,?3 FROM am WHERE a=?1 AND estado='amigos' AND b<>?2 AND ?3<>'' ON CONFLICT DO NOTHING", v, n, u.nick || ''),
    q('UPDATE OR IGNORE era SET novo=?2 WHERE novo=?1', v, n), q('UPDATE OR IGNORE era SET am=?2 WHERE am=?1', v, n), q('DELETE FROM era WHERE am=?1 OR novo=?1 OR am=novo', v),
    muda('?2,b', 'a'), muda('a,?2', 'b'), q('DELETE FROM am WHERE a=?1 OR b=?1', v),
    q("UPDATE am SET estado='amigos' WHERE estado='pedido' AND (a=?1 OR b=?1) AND EXISTS (SELECT 1 FROM am x WHERE x.a=am.b AND x.b=am.a)", n),   // cada lado tinha pedido ao outro
    q('UPDATE msg SET de=?2 WHERE de=?1', v, n), q('UPDATE msg SET para=?2 WHERE para=?1', v, n), q('DELETE FROM msg WHERE para=?1 AND de=?1', n),
    q('UPDATE midia SET de=?2 WHERE de=?1', v, n), q('UPDATE midia SET para=?2 WHERE para=?1', v, n),
    q('UPDATE OR IGNORE fotos SET dev=?2 WHERE dev=?1', v, n), q('DELETE FROM fotos WHERE dev=?1', v), q('UPDATE risco SET dev=?2 WHERE dev=?1', v, n),
    q('UPDATE us SET uniu=?2 WHERE uniu=?1', v, n), q("UPDATE us SET uniu=?2, vis='invisivel', la=NULL, lo=NULL, pt=NULL, aniv=NULL WHERE dev=?1", v, n)]);
  if (env.TOQUE) await env.TOQUE.get(env.TOQUE.idFromName(v)).mudou(v).catch(() => { });
  const l = (await q("SELECT b FROM am WHERE a=?1 AND estado='amigos' LIMIT 40", n).all()).results || []; await acorda(env, [n, ...l.map(x => x.b)]);
  return fim(false, lida);
}

/* áudio e fotos do chat (21/12/2026): D1 grátis, por isso pequenos, com limite por dia e apagados depois de abertos */
const MAX_MIDIA = 700000, MIDIA_DIA = 60, MIDIA_TOTAL = 480, MAX_PDF = 1300000, PDF_TOTAL = 90;   // base64: 700 KB (~512 KB) voz/foto, 1,3 MB (~950 KB) PDF; 480 × 0,7 + 90 × 1,3 = 453 MB, abaixo dos 500 MB grátis da D1
const TIPOS = { voz: [/^data:audio\/(mp4|webm|ogg|aac|mpeg)(;codecs=[a-z0-9.,"]+)?;base64,/, '🎤 Mensagem de voz'], foto: [/^data:image\/jpeg;base64,/, '📷 Foto'], pdf: [/^data:application\/pdf;base64,JVBERi/, '📄 ficheiro.pdf'] };
async function midia(env, b, u) {
  const T = Object.hasOwn(TIPOS, b.tipo) ? TIPOS[b.tipo] : null, dados = typeof b.dados === 'string' ? b.dados : '';
  if (!T || !T[0].test(dados.slice(0, 80)) || !/^[A-Za-z0-9+/=]+$/.test(dados.slice(dados.indexOf(';base64,') + 8))) return [{ erro: 'ficheiro inválido' }, 400];
  const pdf = b.tipo === 'pdf', nome = pdf && s(b.nome, 80).replace(/[\u0000-\u001f<>]/g, ''), txt = nome ? '📄 ' + nome : T[1];
  if (dados.length > (pdf ? MAX_PDF : MAX_MIDIA)) return [{ erro: 'demasiado grande' }, 413];
  const o = await porNick(env, normNick(b.para)), a = o && await env.DB.prepare('SELECT 1 AS x FROM am WHERE a=?1 AND b=?2 AND estado=\'amigos\'').bind(u.dev, o.dev).first();
  if (!a) return [{ erro: 'só para amigos' }, 403];
  const c = cod(b.c), ja = c && await env.DB.prepare('SELECT id FROM msg WHERE de=?1 AND c=?2').bind(u.dev, c).first(); if (ja) return [{ ok: true, id: ja.id }];   // já tinha chegado: a resposta é que se perdeu
  const agora = Date.now(), n = await env.DB.prepare('SELECT (SELECT COUNT(*) FROM midia WHERE de=?1 AND at>?2) AS eu, (SELECT COUNT(*) FROM midia WHERE (tipo=\'pdf\')=?3) AS tudo').bind(u.dev, agora - DIA, pdf ? 1 : 0).first();
  if (n.eu >= MIDIA_DIA) return [{ erro: 'demasiados áudios e fotos hoje' }, 429];
  if (n.tudo >= (pdf ? PDF_TOTAL : MIDIA_TOTAL)) return [{ erro: 'servidor cheio, tente mais tarde' }, 503];
  const r = await env.DB.batch([
    env.DB.prepare('INSERT INTO msg(de,para,t,at,c) VALUES(?1,?2,?3,?4,?5)').bind(u.dev, o.dev, txt, agora, c),
    env.DB.prepare('INSERT INTO midia(id,de,para,tipo,dur,dados,at) VALUES(last_insert_rowid(),?1,?2,?3,?4,?5,?6)').bind(u.dev, o.dev, b.tipo, Math.max(0, Math.min(600, Math.round(+b.dur || 0))), dados, agora)]);
  await acorda(env, [o.dev]);
  return [{ ok: true, id: r[0].meta.last_row_id }];
}
async function midiaLer(env, b, u) {
  const id = Math.floor(+b.id); if (!id) return [{ erro: 'id' }, 400];
  const x = await env.DB.prepare('SELECT tipo,dur,dados,lida FROM midia WHERE id=?1 AND para=?2').bind(id, u.dev).first();
  if (!x) return [{ erro: 'já não existe' }, 404];
  if (!x.lida) await env.DB.prepare('UPDATE midia SET lida=?2 WHERE id=?1').bind(id, Date.now()).run();
  return [{ tipo: x.tipo, dur: x.dur, dados: x.dados }];
}

/* foto de perfil (22/12): vista só por amigos aceites; pequena (160 px) e com teto total por causa dos 500 MB grátis da D1 */
const MAX_FOTO = 16000, FOTOS_TOTAL = 2500;   // 2500 × 16 KB = 40 MB
async function foto(env, b, u) {
  const d = typeof b.dados === 'string' ? b.dados : null;
  if (d === '') { await env.DB.prepare('DELETE FROM fotos WHERE dev=?1').bind(u.dev).run(); return [{ ok: true, v: 0 }]; }
  if (!d || d.length > MAX_FOTO || !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(d)) return [{ erro: 'foto inválida' }, 400];
  const n = await env.DB.prepare('SELECT (SELECT COUNT(*) FROM fotos) AS tudo, (SELECT v FROM fotos WHERE dev=?1) AS v').bind(u.dev).first();
  if (!n.v && n.tudo >= FOTOS_TOTAL) return [{ erro: 'servidor cheio, tente mais tarde' }, 503];
  const v = Math.max(Date.now(), (n.v || 0) + 1);
  await env.DB.prepare('INSERT INTO fotos(dev,v,dados) VALUES(?1,?2,?3) ON CONFLICT(dev) DO UPDATE SET v=?2, dados=?3').bind(u.dev, v, d).run();
  return [{ ok: true, v }];
}
async function fotoLer(env, b, u) {
  const f = await env.DB.prepare('SELECT f.v,f.dados FROM us o JOIN am ON am.a=?1 AND am.b=o.dev AND am.estado=\'amigos\' JOIN fotos f ON f.dev=o.dev WHERE o.nick=?2').bind(u.dev, normNick(b.nick)).first();
  return f ? [{ v: f.v, dados: f.dados }] : [{ erro: 'sem foto' }, 404];
}

async function pedido(env, b, u) {
  if (!u.nick) return [{ erro: 'escolha primeiro o seu @apelido' }, 400];
  const o = await achar(env, b.nick); if (!o) return [{ erro: '@apelido não encontrado' }, 404];
  if (o.dev === u.dev) return [{ erro: 'é o seu próprio @apelido' }, 400];
  const inv = await env.DB.prepare('SELECT estado FROM am WHERE a=?1 AND b=?2').bind(o.dev, u.dev).first();
  if (inv && inv.estado === 'amigos') return [{ ok: true, estado: 'amigos' }];
  if (inv && inv.estado === 'pedido') { await amizade(env, u.dev, o.dev); await acorda(env, [o.dev]); return [{ ok: true, estado: 'amigos' }]; }
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM am WHERE a=?1 AND estado=\'pedido\' AND t>?2').bind(u.dev, Date.now() - DIA).first();
  if (n && n.n >= 30) return [{ erro: 'demasiados pedidos hoje' }, 429];
  await env.DB.prepare('INSERT INTO am(a,b,estado,t) VALUES(?1,?2,\'pedido\',?3) ON CONFLICT(a,b) DO NOTHING').bind(u.dev, o.dev, Date.now()).run(); await acorda(env, [o.dev]);
  return [{ ok: true, estado: 'pedido' }];
}
const amizade = (env, a, b) => env.DB.batch([
  env.DB.prepare('INSERT INTO am(a,b,estado,t) VALUES(?1,?2,\'amigos\',?3) ON CONFLICT(a,b) DO UPDATE SET estado=\'amigos\', t=?3').bind(a, b, Date.now()),
  env.DB.prepare('INSERT INTO am(a,b,estado,t) VALUES(?1,?2,\'amigos\',?3) ON CONFLICT(a,b) DO UPDATE SET estado=\'amigos\', t=?3').bind(b, a, Date.now())]);

async function responder(env, b, u) {
  const o = await porNick(env, normNick(b.nick)); if (!o) return [{ erro: '@apelido não encontrado' }, 404];
  const p = await env.DB.prepare('SELECT 1 AS x FROM am WHERE a=?1 AND b=?2 AND estado=\'pedido\'').bind(o.dev, u.dev).first();
  if (!p) return [{ erro: 'sem pedido' }, 404];
  if (b.aceitar) { await amizade(env, u.dev, o.dev); await acorda(env, [o.dev]); } else await env.DB.prepare('DELETE FROM am WHERE a=?1 AND b=?2').bind(o.dev, u.dev).run();
  return [{ ok: true }];
}
async function remover(env, b, u) {
  const o = await porNick(env, normNick(b.nick)); if (!o) return [{ ok: true }];
  // so:'pedido' = "Cancelar pedido": se o outro aceitou entretanto, a amizade mantém-se
  if (b.so === 'pedido') {
    await env.DB.prepare('DELETE FROM am WHERE a=?1 AND b=?2 AND estado=\'pedido\'').bind(u.dev, o.dev).run();
    const f = await env.DB.prepare('SELECT 1 AS x FROM am WHERE a=?1 AND b=?2 AND estado=\'amigos\'').bind(u.dev, o.dev).first();
    return [{ ok: true, estado: f ? 'amigos' : 'nada' }];
  }
  await env.DB.prepare('DELETE FROM am WHERE (a=?1 AND b=?2) OR (a=?2 AND b=?1)').bind(u.dev, o.dev).run();
  return [{ ok: true }];
}
async function procurar(env, b, u) {
  if (s(b.nick, 200)) { const o = await achar(env, b.nick); return [{ r: o && o.dev !== u.dev ? [{ nick: o.nick, nome: o.nome }] : [] }]; }
  if (!okLL(b.ll)) return [{ erro: 'falta nick ou ll' }, 400];
  const la = +b.ll[1], lo = +b.ll[0], dla = 0.46, dlo = 0.46 / Math.max(0.2, Math.cos(la * Math.PI / 180));
  const rs = (await env.DB.prepare('SELECT nick,nome,la,lo FROM us WHERE vis=\'todos\' AND la BETWEEN ?1 AND ?2 AND lo BETWEEN ?3 AND ?4 AND pt>?5 AND dev<>?6 LIMIT 100').bind(la - dla, la + dla, lo - dlo, lo + dlo, Date.now() - DIA, u.dev).all()).results || [];
  const r = rs.map(x => ({ nick: x.nick, nome: x.nome, km: Math.max(1, Math.round(km([lo, la], [x.lo, x.la]))) })).filter(x => x.km <= 50).sort((a, c) => a.km - c.km).slice(0, 30);
  return [{ r }];
}
async function apagar(env, b, u) {
  // os outros aparelhos da pessoa não podem voltar a criar a conta sozinhos (fica só o código do aparelho, sem dados)
  await env.DB.prepare('INSERT INTO apagou(dev,t) SELECT dev,?2 FROM us WHERE (dev=?1 OR uniu=?1) AND dev<>?3 ON CONFLICT DO NOTHING').bind(u.dev, Date.now(), b.ap ? '' : u.app).run();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM era WHERE am=?1 OR novo=?1').bind(u.dev), env.DB.prepare('DELETE FROM us WHERE uniu=?1').bind(u.dev),
    env.DB.prepare('DELETE FROM am WHERE a=?1 OR b=?1').bind(u.dev),
    env.DB.prepare('DELETE FROM msg WHERE de=?1 OR para=?1').bind(u.dev),
    env.DB.prepare('DELETE FROM midia WHERE de=?1 OR para=?1').bind(u.dev),
    env.DB.prepare('DELETE FROM fotos WHERE dev=?1').bind(u.dev),
    env.DB.prepare('DELETE FROM risco WHERE dev=?1').bind(u.dev),
    env.DB.prepare('DELETE FROM us WHERE dev=?1').bind(u.dev)]);
  return [{ ok: true }];
}

async function riscoNovo(env, b, u) {
  const tipo = RTIPOS.has(b.tipo) ? b.tipo : 'Outro', txt = s(b.txt, 280); if (!txt || !okLL(b.ll)) return [{ erro: 'falta texto ou posição' }, 400];
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM risco WHERE dev=?1 AND at>?2').bind(u.dev, Date.now() - DIA).first();
  if (n && n.n >= 10) return [{ erro: 'demasiados avisos hoje' }, 429];
  const r = await env.DB.prepare('INSERT INTO risco(dev,tipo,txt,area,la,lo,at) VALUES(?1,?2,?3,?4,?5,?6,?7)').bind(u.dev, tipo, txt, s(b.area, 80), +(+b.ll[1]).toFixed(3), +(+b.ll[0]).toFixed(3), Date.now()).run();
  return [{ ok: true, id: r.meta.last_row_id }];
}
async function riscoVer(env, b, u) {
  if (!okLL(b.ll)) return [{ erro: 'falta posição' }, 400];
  const la = +b.ll[1], lo = +b.ll[0], dla = 0.9, dlo = 0.9 / Math.max(0.2, Math.cos(la * Math.PI / 180));
  const rs = (await env.DB.prepare('SELECT r.id,r.tipo,r.txt,r.area,r.at,r.util,r.dev,u.nick FROM risco r LEFT JOIN us u ON u.dev=r.dev WHERE r.la BETWEEN ?1 AND ?2 AND r.lo BETWEEN ?3 AND ?4 AND r.at>?5 AND r.denun<3 ORDER BY r.at DESC LIMIT 50').bind(la - dla, la + dla, lo - dlo, lo + dlo, Date.now() - 7 * DIA).all()).results || [];
  return [{ r: rs.map(x => ({ id: x.id, tipo: x.tipo, txt: x.txt, area: x.area, at: x.at, by: x.nick ? '@' + x.nick : 'motorista', util: x.util, meu: x.dev === u.dev })) }];
}
async function riscoVoto(env, b, u, k) {
  const id = Math.floor(+b.id); if (!id) return [{ erro: 'id' }, 400];
  const r = await env.DB.prepare('INSERT INTO rvoto(id,dev,k) VALUES(?1,?2,?3) ON CONFLICT DO NOTHING').bind(id, u.dev, k).run();
  if (r.meta.changes) await env.DB.prepare(k === 'u' ? 'UPDATE risco SET util=util+1 WHERE id=?1' : 'UPDATE risco SET denun=denun+1 WHERE id=?1').bind(id).run();
  return [{ ok: true }];
}

const ROTAS = {
  '/v1/amigos/perfil': perfil, '/v1/amigos/sync': sync, '/v1/amigos/pedido': pedido, '/v1/amigos/responder': responder, '/v1/amigos/juntar': juntar,
  '/v1/amigos/remover': remover, '/v1/amigos/procurar': procurar, '/v1/amigos/apagar': apagar,
  '/v1/amigos/midia': midia, '/v1/amigos/midia/ler': midiaLer, '/v1/amigos/foto': foto, '/v1/amigos/foto/ler': fotoLer,
  '/v1/riscos': riscoNovo, '/v1/riscos/ver': riscoVer, '/v1/riscos/util': (e, b, u) => riscoVoto(e, b, u, 'u'), '/v1/riscos/denunciar': (e, b, u) => riscoVoto(e, b, u, 'd'),
};
export const rotaAmigos = p => ROTAS[p];

export async function tratarAmigos(fn, path, req, env) {
  if (req.method !== 'POST') return [{ erro: 'use POST' }, 405];
  const txt = await req.text(); if (txt.length > (path === '/v1/amigos/midia' ? MAX_PDF + 2000 : 20000)) return [{ erro: 'demasiado grande' }, 413];
  let b; try { b = JSON.parse(txt); } catch (e) { return [{ erro: 'JSON inválido' }, 400]; }
  if (!b || typeof b !== 'object') return [{ erro: 'JSON inválido' }, 400];
  await tabelasAmigos(env);
  const u = await quem(env, b, path === '/v1/amigos/perfil' || path === '/v1/amigos/juntar' || path === '/v1/riscos'); if (!u) return await foiApagada(env, b.dev) ? [{ erro: 'conta apagada' }, 410] : [{ erro: 'telemóvel não reconhecido' }, 401];
  if (path.startsWith('/v1/amigos/') && path !== '/v1/amigos/juntar' && path !== '/v1/amigos/perfil' && path !== '/v1/amigos/apagar' && !u.nick) return [{ erro: 'escolha primeiro o seu @apelido' }, 400];
  return fn(env, b, u);
}

export async function limparAmigos(env) {
  await tabelasAmigos(env);
  const a = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM msg WHERE (ent IS NOT NULL AND ent < ?1) OR at < ?2').bind(a - 30 * DIA, a - 60 * DIA),
    env.DB.prepare('DELETE FROM midia WHERE (lida IS NOT NULL AND lida < ?1) OR at < ?2').bind(a - DIA, a - 14 * DIA),
    env.DB.prepare('DELETE FROM risco WHERE at < ?1').bind(a - 8 * DIA),
    env.DB.prepare('DELETE FROM apagou WHERE t < ?1').bind(a - 400 * DIA),
    env.DB.prepare('DELETE FROM rvoto WHERE id NOT IN (SELECT id FROM risco)'),
    env.DB.prepare('UPDATE us SET la=NULL, lo=NULL WHERE pt < ?1').bind(a - 2 * DIA)]);
}

/* GET /a/<apelido> (21/12): página do link de convite */
const CONV = {
  pt: ['convidou você para o AVENTOR', 'Instale o app', 'No app, abra Amigos e escolha o seu apelido', 'Procure por', 'Baixar o AVENTOR (Android)', 'Convite inválido'],
  es: ['te ha invitado a AVENTOR', 'Instala la app', 'En la app, abre Amigos y elige tu apodo', 'Busca', 'Descargar AVENTOR (Android)', 'Invitación no válida'],
  en: ['invited you to AVENTOR', 'Install the app', 'In the app, open Friends and choose your nickname', 'Search for', 'Download AVENTOR (Android)', 'Invalid invitation'] };
export function paginaConvite(path, req) {
  const l = (req.headers.get('Accept-Language') || 'pt').slice(0, 2).toLowerCase(), g = CONV[l] ? l : 'en', T = CONV[g];
  let n = ''; try { n = normNick(decodeURIComponent(path.slice(3).replace(/\/$/, ''))); } catch (e) { }
  const ok = nickOk(n);   // só a-z 0-9 . _ : seguro no HTML
  const corpo = ok ? `<h1>@${n}</h1><p>${T[0]}</p><ol><li>${T[1]}</li><li>${T[2]}</li><li>${T[3]} <b>@${n}</b></li></ol><a href="/teste">${T[4]}</a>` : `<h1>${T[5]}</h1>`;
  return new Response(`<!doctype html><html lang="${g}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>AVENTOR</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#07101f;color:#eaf2ff;font:18px/1.5 system-ui,sans-serif}main{max-width:380px;padding:28px}h1{margin:0;color:#35c8ff;font-size:32px;overflow-wrap:anywhere}p{margin:4px 0 20px}ol{padding-left:22px}li{margin:8px 0}a{display:block;margin-top:26px;padding:16px;border-radius:14px;background:#1689e0;color:#fff;text-align:center;text-decoration:none;font-weight:700}</style><main>${corpo}</main></html>`,
    { status: ok ? 200 : 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
