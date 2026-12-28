/* AVENTOR – quanto o serviço está a ser usado, para avisar antes de chegar aos limites grátis (v50, 28/12/2026).
   Só totais do dia: nenhum e-mail, telemóvel, apelido ou posição entra aqui.
   GET /v1/uso -> { nivel:'folgado'|'perto'|'limite', dias:[{ dia, motoristas:'menos de 10', pedidos_pct, base_pct, vel_pct }] }  (últimos 7 dias; faixas e percentagens, não o número certo)
   motoristas = contas que abriram o app nas 24 h antes das 04:10 UTC. pedidos = amostra de 1 em 50 (o plano grátis só deixa escrever 100 000 linhas por dia).
   Limites grátis: 100 000 pedidos/dia, 500 MB por base, 100 000 linhas escritas/dia. MOT = escolha nossa: o servidor público de rotas não é para apps com muita gente
   (100 pedidos/s para o mundo todo, 1/s por pessoa) e cada motorista faz umas centenas de pedidos por dia ao nosso. */
const AMOSTRA = 50, MAX_PED = 100000, MAX_BASE = 500e6, MAX_ESCR = 100000, DIA = 86400000;
const MOT = { perto: 100, limite: 200 }, PCT = { perto: 60, limite: 85 };
const FAIXAS = [10, 25, 50, 100, 200, 500, 1000, 5000];
const diaDe = t => new Date(t).toISOString().slice(0, 10);
let pronto = false;
async function tabela(env) {
  if (pronto) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS uso (dia TEXT PRIMARY KEY, ped INTEGER DEFAULT 0, mot INTEGER, base INTEGER, vel INTEGER)').run();
  pronto = true;
}
/* em cada pedido; nunca atrasa nem estraga a resposta */
export function contaPedido(env, ctx, sorte = Math.random()) {
  if (!env.DB || !ctx || !ctx.waitUntil || sorte >= 1 / AMOSTRA) return;
  ctx.waitUntil((async () => { try { await tabela(env); await env.DB.prepare('INSERT INTO uso(dia,ped) VALUES(?1,?2) ON CONFLICT(dia) DO UPDATE SET ped=uso.ped+?2').bind(diaDe(Date.now()), AMOSTRA).run(); } catch (e) { } })());
}
/* 04:10 UTC: fecha o dia anterior */
export async function fecharUso(env, agora = Date.now()) {
  await tabela(env);
  const dia = diaDe(agora - DIA);
  const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM conta WHERE ult>=?1').bind(agora - DIA).all();
  const v = await env.DB.prepare('SELECT n FROM cota WHERE dia=?1').bind(dia).first();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO uso(dia,mot,base,vel) VALUES(?1,?2,?3,?4) ON CONFLICT(dia) DO UPDATE SET mot=?2, base=?3, vel=?4').bind(dia, c.results[0].n, (c.meta && c.meta.size_after) || 0, (v && v.n) || 0),
    env.DB.prepare('DELETE FROM uso WHERE dia<?1').bind(diaDe(agora - 90 * DIA))]);
}
export async function verUso(env) {
  await tabela(env);
  const { results } = await env.DB.prepare('SELECT * FROM uso WHERE mot IS NOT NULL ORDER BY dia DESC LIMIT 7').all();
  let n = 0; const sobe = (x, l) => { n = Math.max(n, x >= l.limite ? 2 : x >= l.perto ? 1 : 0); };
  const dias = results.map(r => {
    const p = { pedidos_pct: Math.round((r.ped || 0) / MAX_PED * 100), base_pct: Math.round((r.base || 0) / MAX_BASE * 100), vel_pct: Math.round((r.vel || 0) / MAX_ESCR * 100) };
    // as velocidades param sozinhas aos 60 % (COTA_VEL): só informam, não sobem o nível
    sobe(r.mot, MOT); sobe(p.pedidos_pct, PCT); sobe(p.base_pct, PCT);
    const f = FAIXAS.find(x => r.mot < x);
    return { dia: r.dia, motoristas: f ? 'menos de ' + f : '5000 ou mais', ...p };
  });
  return { nivel: ['folgado', 'perto', 'limite'][n], dias };
}
