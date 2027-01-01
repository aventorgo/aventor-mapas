/* AVENTOR – painel do dono (v57, 1/1/2027): quem está a usar o app, quanto tempo, downloads e aparelhos novos.
   App com conta:  POST /v1/conta/uso           { tok, seg, nav:0|1, vei, fim?:1 } -> { ok, cada }
                     seg = segundos de uso desde o último envio; fim = saiu do app; cada = segundos até ao próximo envio
   App do dono:    POST /v1/conta/painel/entrar { email, h, dev } -> { pk }
                     só para a conta em DONO; qualquer outra recebe a resposta de palavra-passe errada. Não abre sessão: não tira nenhum aparelho da conta
                   POST /v1/conta/painel/ver    { pk } -> { agora, hoje:{ baixaram, instalaram, abriram }, gente:[{ nome, on, nav, vei, ult, hoje, seg }] }
                     seg = segundos de uso hoje; null = app antigo, que só diz a última vez
   Nunca guarda nem mostra posição. Um registo por conta e dia, apagado ao fim de 90 dias e com a conta.
   Dois aparelhos da mesma conta não contam a dobrar: cada envio soma no máximo o tempo que passou desde o anterior. */
import { sha, igual, aleat, quem, VIT_SAL } from './contas.js';
const DONO = '82db1de3a2039e41db6380cfb8173b5008335077dcb5211b55b3014a726a0220';   // sha256(VIT_SAL + e-mail); o repositório é público: nunca escrever o e-mail
const DONO_ATE = Date.UTC(2027, 0, 1, 14);   // a conta do dono já existia: se um dia for apagada, quem registar o mesmo e-mail depois não entra no painel
const DIA = 86400000, CADA = 300, VIVO = 420000, FUSO = 'Europe/Lisbon';
const VEI = ['truck', 'camper', 'van', 'bus', 'car', 'moto'];
const s = (x, n) => (typeof x === 'string' ? x.trim().slice(0, n) : '');
const diaDe = t => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);

let pronto = false;
export async function tabelasPainel(env) {
  if (pronto) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS pres (email TEXT, dia TEXT, seg INTEGER DEFAULT 0, ult INTEGER, nav INTEGER DEFAULT 0, vei TEXT, fim INTEGER DEFAULT 0, dev TEXT, PRIMARY KEY(email,dia))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS baixa (dia TEXT PRIMARY KEY, n INTEGER DEFAULT 0)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS inst (dev TEXT PRIMARY KEY, dia TEXT)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS painelk (pk TEXT PRIMARY KEY, email TEXT, dev TEXT, t INTEGER)')]);
  // os aparelhos de antes do painel não contam como novos
  if (!(await env.DB.prepare('SELECT 1 AS x FROM inst LIMIT 1').first())) await env.DB.prepare("INSERT OR IGNORE INTO inst(dev,dia) SELECT dev,'' FROM sessao WHERE dev IS NOT NULL UNION SELECT dev,'' FROM conta WHERE dev IS NOT NULL UNION SELECT dev,'' FROM vaga WHERE dev IS NOT NULL").run();
  pronto = true;
}
/* primeira vez que alguém entra numa conta neste aparelho (chamado ao abrir sessão); nunca estraga a entrada */
export async function instalou(env, dev) { try { await env.DB.prepare('INSERT OR IGNORE INTO inst(dev,dia) VALUES(?1,?2)').bind(dev, diaDe(Date.now())).run(); } catch (e) { } }
/* link /teste: conta o toque; robôs e pré-visualizações de mensagens não */
export function baixou(req, env, ctx) {
  if (!env.DB || req.method !== 'GET' || /bot|crawl|spider|preview|facebookexternalhit|whatsapp|curl|wget|python/i.test(req.headers.get('User-Agent') || 'bot')) return;
  ctx.waitUntil((async () => { try { await env.DB.prepare('INSERT INTO baixa(dia,n) VALUES(?1,1) ON CONFLICT(dia) DO UPDATE SET n=baixa.n+1').bind(diaDe(Date.now())).run(); } catch (e) { } })());
}
async function uso(env, b) {
  const q = await quem(env, s(b.tok, 64)); if (!q) return [{ erro: 'Sessão terminada. Entre de novo.' }, 401];
  const t = Date.now(), v = await env.DB.prepare('SELECT ult, fim, dev FROM pres WHERE email=?1 ORDER BY dia DESC LIMIT 1').bind(q.email).first();
  const seg = Math.round(Math.max(0, Math.min(+b.seg || 0, v ? (t - v.ult) / 1000 + 5 : 900, 86400)));
  // fechar o app num aparelho não põe a pessoa off-line se o outro dela continua ligado
  if (b.fim && v && v.dev !== q.dev && !v.fim && t - v.ult < VIVO) return [{ ok: true, cada: CADA }];
  await env.DB.prepare('INSERT INTO pres(email,dia,seg,ult,nav,vei,fim,dev) VALUES(?1,?2,?3,?4,?5,?6,?7,?8) ON CONFLICT(email,dia) DO UPDATE SET seg=MIN(86400,pres.seg+?3), ult=?4, nav=?5, vei=?6, fim=?7, dev=?8')
    .bind(q.email, diaDe(t), seg, t, b.nav ? 1 : 0, VEI.includes(b.vei) ? b.vei : '', b.fim ? 1 : 0, q.dev).run();
  return [{ ok: true, cada: CADA }];
}
async function painelEntrar(env, b) {
  const errado = [{ erro: 'E-mail ou palavra-passe errados' }, 401];
  const email = s(b.email, 254).toLowerCase(), h = s(b.h, 64), dev = s(b.dev, 64), t = Date.now();
  if (!/^[0-9a-f]{64}$/.test(h) || !igual(await sha(VIT_SAL + email), DONO)) return errado;
  const c = await env.DB.prepare('SELECT * FROM conta WHERE email=?1').bind(email).first();
  if (!c || c.criado > DONO_ATE) return errado;
  if (c.bloq > t) return [{ erro: 'Muitas tentativas. Tente de novo daqui a 15 minutos.' }, 429];
  if (!igual(await sha(c.sal + h), c.hash)) {
    const f = (c.falhas || 0) + 1;
    await env.DB.prepare('UPDATE conta SET falhas=?2, bloq=?3 WHERE email=?1').bind(email, f >= 5 ? 0 : f, f >= 5 ? t + 15 * 60000 : 0).run();
    return errado;
  }
  const pk = aleat(32);
  await env.DB.batch([
    env.DB.prepare('UPDATE conta SET falhas=0, bloq=0 WHERE email=?1').bind(email),
    env.DB.prepare('DELETE FROM painelk WHERE dev=?1').bind(dev),
    env.DB.prepare('INSERT INTO painelk(pk,email,dev,t) VALUES(?1,?2,?3,?4)').bind(await sha(pk), email, dev, t)]);
  return [{ pk }];
}
async function painelVer(env, b) {
  const pk = s(b.pk, 64), t = Date.now(), hoje = diaDe(t), ini = t - 30 * DIA;
  const k = /^[0-9a-f]{64}$/.test(pk) ? await env.DB.prepare('SELECT p.email AS email FROM painelk p JOIN conta c ON c.email=p.email WHERE p.pk=?1 AND p.t>?2 AND c.criado<=?3').bind(await sha(pk), t - 180 * DIA, DONO_ATE).first() : null;
  if (!k || !igual(await sha(VIT_SAL + k.email), DONO)) return [{ erro: 'Entre de novo.' }, 401];
  const [g, p, bx, ins] = await env.DB.batch([
    env.DB.prepare('SELECT email, nome, ult FROM conta WHERE ult>=?1 ORDER BY ult DESC LIMIT 300').bind(ini),
    env.DB.prepare('SELECT * FROM pres WHERE dia>=?1 ORDER BY dia').bind(diaDe(ini)),
    env.DB.prepare('SELECT n FROM baixa WHERE dia=?1').bind(hoje),
    env.DB.prepare('SELECT COUNT(*) AS n FROM inst WHERE dia=?1').bind(hoje)]);
  const ultimo = {}; for (const x of p.results) ultimo[x.email] = x;
  const gente = g.results.map(c => {
    const x = ultimo[c.email], on = !!x && !x.fim && t - x.ult < VIVO, ult = Math.max(c.ult, x ? x.ult : 0), deHoje = diaDe(ult) === hoje;
    return { nome: c.nome || c.email, on, nav: on && !!x.nav, vei: x ? x.vei : '', ult, hoje: deHoje, seg: x && x.dia === hoje ? x.seg : null };
  }).sort((a, z) => z.on - a.on || z.hoje - a.hoje || (z.hoje ? (z.seg || 0) - (a.seg || 0) : 0) || z.ult - a.ult);
  return [{ agora: t, hoje: { baixaram: bx.results[0] ? bx.results[0].n : 0, instalaram: ins.results[0].n, abriram: gente.filter(x => x.hoje).length }, gente }];
}
export const ROTAS_PAINEL = { '/v1/conta/uso': uso, '/v1/conta/painel/entrar': painelEntrar, '/v1/conta/painel/ver': painelVer };
export const apagarPainel = (env, email) => [env.DB.prepare('DELETE FROM pres WHERE email=?1').bind(email), env.DB.prepare('DELETE FROM painelk WHERE email=?1').bind(email)];
export async function limparPainel(env) {
  await tabelasPainel(env); const d = diaDe(Date.now() - 90 * DIA);
  await env.DB.batch([env.DB.prepare('DELETE FROM pres WHERE dia<?1').bind(d), env.DB.prepare('DELETE FROM baixa WHERE dia<?1').bind(d), env.DB.prepare('DELETE FROM painelk WHERE t<?1').bind(Date.now() - 180 * DIA),
    // aparelho que já não está em nenhuma conta: sai ao fim de 90 dias
    env.DB.prepare('DELETE FROM inst WHERE dia<?1 AND dev NOT IN (SELECT dev FROM sessao WHERE dev IS NOT NULL UNION SELECT dev FROM conta WHERE dev IS NOT NULL UNION SELECT dev FROM vaga WHERE dev IS NOT NULL)').bind(d)]);
}
