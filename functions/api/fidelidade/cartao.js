import { json } from "../../../lib/auth.js";
import { bancoFidelidade, lerRegra, clientePorCodigo, resumoCliente, limparCodigoCliente, chaveCartaoValida, enfileirarSync } from "../../../lib/fidelidade.js";
import { walletConfigurado } from "../../../lib/google-wallet.js";

// Cartão do cliente: público, mas só com código + chave secreta do link
// (#CODIGO.chave), igual ao acompanhamento de pedido.
async function clienteDoLink(request, env) {
  const u = new URL(request.url);
  const codigo = limparCodigoCliente(u.searchParams.get("c"));
  const chave = u.searchParams.get("k") || "";
  if (!codigo || !chaveCartaoValida(chave)) return null;
  const db = await bancoFidelidade(env);
  const cliente = await clientePorCodigo(db, codigo);
  if (!cliente || cliente.chave !== chave) return null;
  return { db, cliente };
}

export async function onRequestGet({ request, env }) {
  const achou = await clienteDoLink(request, env);
  if (!achou) return json({ erro: "Link do cartão inválido. Peça o link de novo no balcão." }, 404);
  const regra = await lerRegra(env);
  const resumo = await resumoCliente(achou.db, achou.cliente, regra);
  return json({
    nome: resumo.primeiroNome,
    codigo: resumo.codigo,
    ativo: resumo.ativo,
    programaAtivo: regra.ativo,
    googleWallet: walletConfigurado(env),
    saldo: resumo.saldo,
    meta: resumo.meta,
    faltam: resumo.faltam,
    premio: resumo.premio,
    minimo: regra.minimo,
    premiosDisponiveis: resumo.premiosDisponiveis.map((p) => ({ descricao: p.descricao, criado: p.criado })),
    historico: resumo.historico.map((s) => ({ origem: s.origem, status: s.status, criado: s.criado }))
  });
}

// Sair do programa (e voltar, se mudar de ideia) pelo próprio cartão.
export async function onRequestPost({ request, env }) {
  const achou = await clienteDoLink(request, env);
  if (!achou) return json({ erro: "Link do cartão inválido." }, 404);
  let b = {};
  try { b = await request.json(); } catch (e) {}
  const agora = Date.now();
  if (b.acao === "sair") {
    await achou.db.prepare("UPDATE fidelidade_clientes SET saiu_em = ?, atualizado = ? WHERE fone = ?")
      .bind(agora, agora, achou.cliente.fone).run();
    await enfileirarSync(env, achou.cliente.fone, "saiu-do-programa");
    return json({ ok: true, ativo: false });
  }
  if (b.acao === "voltar") {
    await achou.db.prepare("UPDATE fidelidade_clientes SET saiu_em = NULL, aceite_em = ?, atualizado = ? WHERE fone = ?")
      .bind(agora, agora, achou.cliente.fone).run();
    await enfileirarSync(env, achou.cliente.fone, "voltou-ao-programa");
    return json({ ok: true, ativo: true });
  }
  return json({ erro: "Ação inválida." }, 400);
}
