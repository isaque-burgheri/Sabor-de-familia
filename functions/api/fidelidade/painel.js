import { autorizado, json } from "../../../lib/auth.js";
import { bancoFidelidade, lerRegra, buscarCliente, resumoCliente, chaveCartaoNova, estadoWallet, reprocessarSync } from "../../../lib/fidelidade.js";

// Tela Fidelidade do painel: números do programa, busca de cliente e
// reemissão do link do cartão. Tudo com a senha do painel.
export async function onRequestGet({ request, env }) {
  if (!await autorizado(request, env)) return json({ erro: "Entre de novo com a senha." }, 401);
  const db = await bancoFidelidade(env);
  const regra = await lerRegra(env);
  const q = new URL(request.url).searchParams.get("q");
  if (q) {
    const cliente = await buscarCliente(db, q);
    if (!cliente) return json({ cliente: null });
    const resumo = await resumoCliente(db, cliente, regra);
    return json({ cliente: resumo, regra });
  }
  const n = async (sql) => { const r = await db.prepare(sql).first(); return r ? r.n : 0; };
  const erros = await db.prepare(
    "SELECT contexto, fone, pedido_id, erro, criado FROM fidelidade_erros ORDER BY criado DESC LIMIT 5"
  ).all();
  return json({
    regra,
    numeros: {
      participantes: await n("SELECT COUNT(*) AS n FROM fidelidade_clientes"),
      ativos: await n("SELECT COUNT(*) AS n FROM fidelidade_clientes WHERE saiu_em IS NULL"),
      selosNoSaldo: await n("SELECT COUNT(*) AS n FROM fidelidade_selos WHERE status = 'ativo'"),
      selosDados: await n("SELECT COUNT(*) AS n FROM fidelidade_selos WHERE status != 'estornado'"),
      premiosDisponiveis: await n("SELECT COUNT(*) AS n FROM fidelidade_premios WHERE status = 'disponivel'"),
      premiosResgatados: await n("SELECT COUNT(*) AS n FROM fidelidade_premios WHERE status = 'resgatado'")
    },
    erros: erros.results,
    wallet: await estadoWallet(env)
  });
}

// Reemite o link do cartão (troca a chave; o link antigo para de funcionar)
// ou reprocessa as sincronizações pendentes da Google Wallet.
export async function onRequestPost({ request, env }) {
  if (!await autorizado(request, env)) return json({ erro: "Entre de novo com a senha." }, 401);
  let b;
  try { b = await request.json(); } catch { return json({ erro: "Dados inválidos." }, 400); }
  if (b && b.acao === "reprocessar-wallet") return json({ ok: true, ...(await reprocessarSync(env)) });
  if (!b || b.acao !== "reemitir") return json({ erro: "Ação inválida." }, 400);
  const db = await bancoFidelidade(env);
  const cliente = await buscarCliente(db, b.q || b.fone || b.codigo || "");
  if (!cliente) return json({ erro: "Cliente não encontrado." }, 404);
  const chave = chaveCartaoNova();
  await db.prepare("UPDATE fidelidade_clientes SET chave = ?, atualizado = ? WHERE fone = ?")
    .bind(chave, Date.now(), cliente.fone).run();
  return json({ ok: true, caminho: "/fidelidade/#" + cliente.codigo + "." + chave });
}
