import { autorizado, json } from "../../lib/auth.js";
import { lerAjustes, saida } from "../../lib/pedidos.js";
import { bancoCozinha, itensComEstado, marcadosDe, marcarItens } from "../../lib/cozinha.js";

// Tela da cozinha (/cozinha): pedidos ativos com itens por estação.
// Mesma senha do painel. GET lista; POST marca/desmarca item ou estação.
export async function onRequestGet({ request, env }) {
  if (!await autorizado(request, env)) return json({ erro: "Entre de novo com a senha." }, 401);
  const db = await bancoCozinha(env);
  const agora = Date.now();
  const { results } = await db.prepare(
    `SELECT * FROM pedidos WHERE status IN ('novo','preparo')
       OR (status = 'pronto' AND saiu IS NULL AND atualizado > ?)
     ORDER BY criado`
  ).bind(agora - 2 * 3600e3).all();
  const marcados = await marcadosDe(db, results.map((r) => r.id));
  const aj = await lerAjustes(env);
  const pedidos = results.map((r) => {
    const p = saida(r);
    return {
      id: p.id, codigo: p.codigo, origem: p.origem, status: p.status, cliente: p.cliente,
      modo: p.modo, mesa: p.mesa || "", obs: p.obs || "", criado: p.criado, atualizado: p.atualizado,
      itens: itensComEstado(p, marcados[p.id])
    };
  });
  const estacoes = [...new Set(pedidos.flatMap((p) => p.itens.map((i) => i.estacao)))].sort();
  return json({
    pedidos, estacoes, agora,
    alertaMin: aj.operacao.cozinhaAlertaMin, atrasoMin: aj.operacao.cozinhaAtrasoMin
  });
}

export async function onRequestPost({ request, env }) {
  if (!await autorizado(request, env)) return json({ erro: "Entre de novo com a senha." }, 401);
  let b = {};
  try { b = await request.json(); } catch (e) { return json({ erro: "Dados inválidos." }, 400); }
  const r = await marcarItens(env, Number(b.pedidoId), {
    indices: Array.isArray(b.indices) ? b.indices : (b.indice != null ? [b.indice] : []),
    estacao: b.estacao || "",
    pronto: !!b.pronto
  });
  if (r.erro) return json({ erro: r.erro }, r.status || 400);
  return json({ ok: true, status: r.pedido.status, itens: r.itens, tudoPronto: r.tudoPronto });
}
