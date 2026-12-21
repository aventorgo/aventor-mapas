/* Migração única (21/12/2026): copia a base D1 da conta Cloudflare antiga para esta.
   A conta antiga tem um Worker pequeno "aventor-exportar" (app/servidor/migrar-exportar.js) que lê a base antiga.
   GET /v1/admin/importar?de=<endereço do exportar>&chave=<chave>            -> cria as tabelas e lista {t, n} da base antiga
   GET /v1/admin/importar?de=...&chave=...&t=<tabela>&off=<n>                -> copia 200 linhas dessa tabela, responde {n, proximo}
   Só a chave certa (guardamos apenas o SHA-256 dela) e só de um endereço *.workers.dev. Apagar este ficheiro depois da migração. */
const HASH = 'f3069f8f9a2ff729886969d676e469064d088c9daa944ac4c502c77e724a5412';

async function sha(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function importar(url, env) {
  const chave = url.searchParams.get('chave') || '', de = url.searchParams.get('de') || '';
  if (!chave || (await sha(chave)) !== HASH) return [{ erro: 'chave' }, 403];
  let base; try { base = new URL(de); } catch (e) { return [{ erro: 'de' }, 400]; }
  if (base.protocol !== 'https:' || !base.hostname.endsWith('.workers.dev')) return [{ erro: 'de' }, 400];
  base.searchParams.set('chave', chave);
  const t = url.searchParams.get('t');
  if (!t) {
    base.searchParams.set('esquema', '1');
    const r = await fetch(base); if (!r.ok) return [{ erro: 'exportar ' + r.status }, 502];
    const lista = await r.json();
    const sqls = lista.filter(x => x.sql).map(x => env.DB.prepare(String(x.sql).replace(/^CREATE\s+(UNIQUE\s+)?(TABLE|INDEX)\s+(IF\s+NOT\s+EXISTS\s+)?/i, (m, u, k) => 'CREATE ' + (u || '') + k + ' IF NOT EXISTS ')));
    if (sqls.length) await env.DB.batch(sqls);
    return [{ tabelas: lista.filter(x => x.tipo === 'table').map(x => ({ t: x.nome, n: x.n })) }, 200];
  }
  if (!/^[A-Za-z0-9_]+$/.test(t)) return [{ erro: 't' }, 400];
  const off = Math.max(0, parseInt(url.searchParams.get('off') || '0', 10) || 0);
  base.searchParams.set('t', t); base.searchParams.set('off', String(off));
  const r = await fetch(base); if (!r.ok) return [{ erro: 'exportar ' + r.status }, 502];
  const linhas = await r.json();
  if (linhas.length) {
    const cols = Object.keys(linhas[0]);
    if (!cols.every(c => /^[A-Za-z0-9_]+$/.test(c))) return [{ erro: 'colunas' }, 400];
    const sql = 'INSERT OR REPLACE INTO "' + t + '" (' + cols.map(c => '"' + c + '"').join(',') + ') VALUES (' + cols.map((c, i) => '?' + (i + 1)).join(',') + ')';
    await env.DB.batch(linhas.map(l => env.DB.prepare(sql).bind(...cols.map(c => l[c]))));
  }
  return [{ n: linhas.length, proximo: linhas.length === 200 ? off + 200 : null }, 200];
}
