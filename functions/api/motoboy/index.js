import { acessoEntregas, json } from "../../../lib/auth.js";
import { banco, saida } from "../../../lib/pedidos.js";
import { rotaSugerida } from "../../../lib/operacao.js";

// Só pedidos de entrega: em andamento + os encerrados hoje (horário de São Paulo).
export async function onRequestGet({ request, env }) {
  if (!await acessoEntregas(request, env)) return json({ erro: "Acesso expirado. Peça um link novo ao restaurante." }, 401);
  const db = await banco(env);
  const agora = Date.now(), dia = 864e5, fuso = 3 * 3600e3;
  const hoje = agora - ((agora - fuso) % dia);
  const { results } = await db.prepare(
    "SELECT * FROM pedidos WHERE modo = 'Entrega' AND (status IN ('novo','preparo','pronto') OR atualizado >= ?) ORDER BY criado"
  ).bind(hoje).all();
  const pedidos = results.map((r) => {
    const p = saida(r);
    return { id: p.id, codigo: p.codigo, status: p.status, cliente: p.cliente, telefone: p.telefone, endereco: p.endereco, pagamento: p.pagamento,
      troco: p.troco, obs: p.obs, taxa: p.taxa, km: p.km, bairro: p.bairro || "", lat: p.lat, lon: p.lon, chave: p.chave, itens: p.itens, total: p.total, consultar: p.consultar, criado: p.criado, atualizado: p.atualizado, saiu: p.saiu ? Number(p.saiu) : null };
  });
  // Rota sugerida (vizinho mais próximo a partir da loja) das entregas
  // que ainda não saíram. É sugestão de ordem, não atribuição automática.
  const rota = rotaSugerida(pedidos.map((p) => ({ ...p, modo: "Entrega" })));
  if (rota) {
    const pos = {};
    rota.paradas.forEach((x) => { pos[x.id] = x; });
    pedidos.forEach((p) => { if (pos[p.id]) { p.posicaoRota = pos[p.id].posicao; p.kmTrecho = pos[p.id].kmTrecho; p.minTrecho = pos[p.id].minTrecho; } });
  }
  return json({ pedidos, rota, agora });
}
