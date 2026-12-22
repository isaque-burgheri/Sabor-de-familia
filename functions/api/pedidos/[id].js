import { autorizado, json } from "../../../lib/auth.js";
import { banco, limparPedido, saida, STATUS } from "../../../lib/pedidos.js";
import { seloDoPedido, estornarSeloDoPedido } from "../../../lib/fidelidade.js";
import { aplicarEstacoes, limparMarcas } from "../../../lib/cozinha.js";

// Muda a etapa do pedido e/ou edita os dados dele.
export async function onRequestPatch({ request, env, params }) {
  if (!await autorizado(request, env)) return json({ erro: "Entre de novo com a senha." }, 401);
  const id = Number(params.id);
  let b;
  try { b = await request.json(); } catch { return json({ erro: "Dados inválidos." }, 400); }
  const sets = [], vals = [];
  if (b.status != null) {
    if (!STATUS.includes(b.status)) return json({ erro: "Etapa inválida." }, 400);
    sets.push("status = ?"); vals.push(b.status);
  }
  // Conta da mesa fechada (pela tela do garçom).
  if (b.fechado != null) { sets.push("fechado = ?"); vals.push(b.fechado ? String(Date.now()) : null); }
  let itensNovos = null;
  if (Array.isArray(b.itens)) {
    const p = limparPedido(b);
    if (!p.itens.length) return json({ erro: "O pedido não tem itens." }, 400);
    p.itens = await aplicarEstacoes(env, p.itens);
    itensNovos = JSON.stringify(p.itens);
    for (const k of ["cliente", "mesa", "telefone", "modo", "endereco", "pagamento", "troco", "obs", "total", "consultar", "taxa", "km", "fone", "bairro", "lat", "lon"]) { sets.push(k + " = ?"); vals.push(p[k]); }
    sets.push("itens = ?"); vals.push(itensNovos);
  }
  if (!sets.length) return json({ erro: "Nada para mudar." }, 400);
  sets.push("atualizado = ?"); vals.push(Date.now());
  const db = await banco(env);
  const antes = await db.prepare("SELECT * FROM pedidos WHERE id = ?").bind(id).first();
  if (!antes) return json({ erro: "Pedido não encontrado." }, 404);
  const r = await db.prepare(`UPDATE pedidos SET ${sets.join(", ")} WHERE id = ? RETURNING *`).bind(...vals, id).first();
  if (!r) return json({ erro: "Pedido não encontrado." }, 404);
  // Itens editados ou pedido cancelado: marcas da cozinha não podem sobrar
  // apontando para item que mudou de posição/sumiu. Reabrir começa do zero.
  if ((itensNovos != null && itensNovos !== antes.itens) || (r.status === "cancelado" && antes.status !== "cancelado")) {
    await limparMarcas(env, id).catch(() => {});
  }
  // Cartão fidelidade: finalizou, ganha selo; cancelou, estorna. Se o
  // telefone mudou num pedido já finalizado, o selo troca de dono.
  // Falha aqui não derruba o pedido, mas volta avisada para o painel.
  let fidelidade = { ok: true };
  if (antes.status === "finalizado" && (r.status !== "finalizado" || (r.fone || "") !== (antes.fone || ""))) {
    fidelidade = await estornarSeloDoPedido(env, antes);
  }
  if (r.status === "finalizado") {
    const f = await seloDoPedido(env, r);
    if (!f.ok) fidelidade = f;
  }
  return json({ pedido: saida(r), ...(fidelidade.ok ? {} : { erroFidelidade: fidelidade.erro }) });
}
