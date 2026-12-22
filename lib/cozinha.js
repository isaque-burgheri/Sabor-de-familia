// Cozinha por estação (KDS): quais itens de cada pedido já ficaram prontos.
// O estado mora no D1 (não no navegador), por posição do item no pedido.
// Marcar é idempotente: mandar "pronto" duas vezes não muda nada na segunda.
import { banco } from "./pedidos.js";

export const ESTACOES = ["chapa", "fritura", "montagem", "bebidas", "cozinha"];
export const ESTACAO_PADRAO = "cozinha";

// Nome de estação seguro: minúsculas, sem acento, curto. Vazio vira o padrão.
export function limparEstacao(v) {
  const s = String(v || "").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24);
  return s || ESTACAO_PADRAO;
}

let pronto = null;
export function bancoCozinha(env) {
  if (!pronto) {
    pronto = banco(env).then((db) => db.prepare(`CREATE TABLE IF NOT EXISTS cozinha_itens (
      pedido_id INTEGER NOT NULL,
      indice INTEGER NOT NULL,
      pronto INTEGER NOT NULL DEFAULT 0,
      atualizado INTEGER NOT NULL,
      PRIMARY KEY (pedido_id, indice))`).run().then(() => db))
      .catch((e) => { pronto = null; throw e; });
  }
  return pronto;
}

// Itens do pedido com estação (padrão para pedidos antigos) e pronto.
export function itensComEstado(pedido, marcados) {
  const itens = typeof pedido.itens === "string" ? JSON.parse(pedido.itens || "[]") : (pedido.itens || []);
  return itens.map((i, indice) => ({
    indice,
    q: i.q, nome: i.nome, opcao: i.opcao || "", obs: i.obs || "", pessoa: i.pessoa || "",
    estacao: limparEstacao(i.estacao),
    pronto: !!(marcados && marcados[indice])
  }));
}

export async function marcadosDe(db, pedidoIds) {
  const mapa = {};
  if (!pedidoIds.length) return mapa;
  const marcas = pedidoIds.map(() => "?").join(",");
  const { results } = await db.prepare(
    `SELECT pedido_id, indice FROM cozinha_itens WHERE pronto = 1 AND pedido_id IN (${marcas})`
  ).bind(...pedidoIds).all();
  results.forEach((r) => { (mapa[r.pedido_id] = mapa[r.pedido_id] || {})[r.indice] = 1; });
  return mapa;
}

// Marca/desmarca itens (por índices ou por estação inteira) e avança ou
// volta o pedido: tudo pronto -> "pronto"; desmarcou algo de um pedido
// pronto que ainda não saiu -> volta para "preparo".
// Devolve { pedido, itens } ou { erro, status }.
export async function marcarItens(env, pedidoId, { indices, estacao, pronto }) {
  const db = await bancoCozinha(env);
  const pedido = await db.prepare("SELECT * FROM pedidos WHERE id = ?").bind(pedidoId).first();
  if (!pedido) return { erro: "Pedido não encontrado.", status: 404 };
  if (pedido.status === "cancelado" || pedido.status === "finalizado") {
    return { erro: "Esse pedido já foi encerrado.", status: 409 };
  }
  if (pedido.saiu) return { erro: "Esse pedido já saiu para entrega.", status: 409 };
  const itens = itensComEstado(pedido, null);
  let alvos;
  if (estacao) {
    const est = limparEstacao(estacao);
    alvos = itens.filter((i) => i.estacao === est).map((i) => i.indice);
  } else {
    alvos = [...new Set((indices || []).map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < itens.length))];
  }
  if (!alvos.length) return { erro: "Nenhum item para marcar.", status: 400 };
  const agora = Date.now(), valor = pronto ? 1 : 0;
  await db.batch(alvos.map((indice) => db.prepare(
    `INSERT INTO cozinha_itens (pedido_id, indice, pronto, atualizado) VALUES (?, ?, ?, ?)
     ON CONFLICT(pedido_id, indice) DO UPDATE SET pronto = excluded.pronto, atualizado = excluded.atualizado`
  ).bind(pedidoId, indice, valor, agora)));
  const marcados = (await marcadosDe(db, [pedidoId]))[pedidoId] || {};
  const comEstado = itensComEstado(pedido, marcados);
  const tudoPronto = comEstado.length > 0 && comEstado.every((i) => i.pronto);
  let status = pedido.status;
  if (tudoPronto && (status === "novo" || status === "preparo")) status = "pronto";
  else if (!tudoPronto && status === "pronto") status = "preparo";
  else if (!tudoPronto && pronto && status === "novo") status = "preparo"; // começou a sair item: está em preparo
  let atualizadoPedido = pedido;
  if (status !== pedido.status) {
    atualizadoPedido = await db.prepare("UPDATE pedidos SET status = ?, atualizado = ? WHERE id = ? RETURNING *")
      .bind(status, agora, pedidoId).first();
  }
  return { pedido: atualizadoPedido, itens: comEstado, tudoPronto };
}

// Pedido editado/cancelado/zerado: apaga as marcas para não sobrar estado
// fantasma apontando para item que mudou de posição ou sumiu.
export async function limparMarcas(env, pedidoId) {
  const db = await bancoCozinha(env);
  if (pedidoId == null) await db.prepare("DELETE FROM cozinha_itens").run();
  else await db.prepare("DELETE FROM cozinha_itens WHERE pedido_id = ?").bind(pedidoId).run();
}

// Estação de cada item pelo cardápio guardado no KV (quem manda é o
// cardápio, não o navegador). Item fora do cardápio mantém o que veio,
// ou o padrão. Sem cardápio no KV, mantém o que veio.
export async function aplicarEstacoes(env, itens) {
  let mapa = null;
  try {
    const dados = env.DADOS && await env.DADOS.get("cardapio", "json");
    if (dados && Array.isArray(dados.categorias)) {
      mapa = {};
      dados.categorias.forEach((c) => (c.itens || []).forEach((it) => { if (it.nome) mapa[it.nome] = limparEstacao(it.estacao); }));
    }
  } catch (e) {}
  return itens.map((i) => ({ ...i, estacao: (mapa && mapa[i.nome]) || limparEstacao(i.estacao) }));
}
