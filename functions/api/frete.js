import { json } from "../../lib/auth.js";
import { calcularFrete, REGRA } from "../../lib/frete.js";
import { lerAjustes, banco } from "../../lib/pedidos.js";
import { taxaComPico, previsao, filaCozinha } from "../../lib/operacao.js";

// Público: o site calcula a taxa de entrega enquanto o cliente fecha o pedido.
const recentes = new Map(); // limite simples por IP (por servidor)
export async function onRequestPost({ request, env }) {
  const ip = request.headers.get("CF-Connecting-IP") || "local", agora = Date.now();
  const lista = (recentes.get(ip) || []).filter((t) => agora - t < 10 * 60e3);
  if (lista.length >= 30) return json({ erro: "Muitas consultas seguidas. Aguarde um pouco." }, 429);
  lista.push(agora); recentes.set(ip, lista);
  if (recentes.size > 5000) recentes.clear();
  let b = {};
  try { b = await request.json(); } catch (e) {}
  const r = await calcularFrete(env, b.endereco, b.cep).catch(() => ({ erro: "O mapa não respondeu. Tente de novo em instantes." }));
  const aj = await lerAjustes(env);
  const { raioKm } = aj;
  // Mais longe que o raio (até a Estação Guaianases), o motoboy não leva.
  if (!r.erro && raioKm && r.km > raioKm) return json({ ...r, fora: true, raioKm, regra: REGRA });
  // Taxa de pico (se ligada no painel) e previsão com a fila atual.
  const pico = taxaComPico(r.taxa, aj.operacao, agora);
  let prev = null;
  if (!r.erro) {
    let fila = 0;
    try { fila = await filaCozinha(await banco(env)); } catch (e) {}
    prev = previsao(aj.operacao, fila, r.km, "Entrega");
  }
  return json({
    ...r, taxa: pico.taxa, taxaBase: r.taxa, pico: pico.pico, picoExtra: pico.extra,
    previsaoMin: prev ? prev.totalMin : null, previsao: prev, raioKm, regra: REGRA
  });
}
