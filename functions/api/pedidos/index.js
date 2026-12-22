import { autorizado, json } from "../../../lib/auth.js";
import { calcularFrete, limparCep } from "../../../lib/frete.js";
import { banco, limparPedido, codigoNovo, codigoValido, resumoIp, saida, faltaContato, STATUS, chaveNova, chaveValida, lerAjustes } from "../../../lib/pedidos.js";
import { seloDoPedido } from "../../../lib/fidelidade.js";
import { estadoCapacidade, taxaComPico, rotaSugerida } from "../../../lib/operacao.js";
import { aplicarEstacoes, limparMarcas } from "../../../lib/cozinha.js";

const CAMPOS = "codigo, origem, status, cliente, modo, endereco, pagamento, troco, obs, itens, total, consultar, ip, criado, atualizado, telefone, mesa, taxa, km, chave, fone, bairro, lat, lon";
const MARCAS = "?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?";
// Quantas vezes o cliente (pelo telefone) já pediu, contando este pedido.
const VEZ = "(SELECT COUNT(*) FROM pedidos q WHERE q.fone = pedidos.fone AND q.status != 'cancelado' AND q.criado <= pedidos.criado)";

// Quadro: pedidos em andamento + os finalizados/cancelados de hoje (horário de São Paulo).
export async function onRequestGet({ request, env }) {
  if (!await autorizado(request, env)) return json({ erro: "Entre de novo com a senha." }, 401);
  const db = await banco(env);
  const agora = Date.now(), dia = 864e5, fuso = 3 * 3600e3;
  const hoje = agora - ((agora - fuso) % dia);
  const { results } = await db.prepare(
    `SELECT *, CASE WHEN length(fone) >= 10 THEN ${VEZ} ELSE 0 END AS vez FROM pedidos WHERE status IN ('novo','preparo','pronto') OR atualizado >= ? ORDER BY criado`
  ).bind(hoje).all();
  const pedidos = results.map(saida);
  // Rota sugerida das entregas que ainda não saíram (sugestão, não atribuição).
  return json({ pedidos, rota: rotaSugerida(pedidos), agora });
}

// Sem senha: pedido vindo do site (botão do WhatsApp). Com senha: pedido anotado no painel.
export async function onRequestPost({ request, env }) {
  let b;
  try { b = await request.json(); } catch { return json({ erro: "Pedido inválido." }, 400); }
  const autor = await autorizado(request, env);
  // Pedido do site: a taxa de entrega é recalculada aqui (não vale a que veio do navegador).
  if (!autor && b && b.modo === "Entrega") {
    const cep = limparCep(b.cep);
    const f = await calcularFrete(env, b.endereco, cep).catch(() => ({ erro: "falhou" }));
    const aj = await lerAjustes(env);
    const { raioKm } = aj;
    if (!f.erro && raioKm && f.km > raioKm) return json({ erro: `Esse endereço fica a ${String(f.km).replace(".", ",")} km. Entregamos até ${String(raioKm).replace(".", ",")} km.` }, 400);
    // Taxa final recalculada aqui, já com a taxa de pico se estiver valendo.
    b.taxa = f.erro ? null : taxaComPico(f.taxa, aj.operacao).taxa; b.km = f.erro ? null : f.km; b.bairro = f.erro ? "" : f.bairro || "";
    b.lat = f.erro ? null : f.lat; b.lon = f.erro ? null : f.lon;
    if (cep && !/\d{5}-?\d{3}/.test(b.endereco || "")) b.endereco = String(b.endereco || "").trim() + ", " + cep.slice(0, 5) + "-" + cep.slice(5);
  }
  const p = limparPedido(b || {});
  if (!p.itens.length) return json({ erro: "O pedido não tem itens." }, 400);
  // Estação de cada item para a tela da cozinha (cardápio manda).
  p.itens = await aplicarEstacoes(env, p.itens);
  const db = await banco(env);
  const agora = Date.now();
  const valores = (codigo, origem, status, ip, mesa, chave) => [codigo, origem, status, p.cliente, p.modo, p.endereco, p.pagamento, p.troco, p.obs, JSON.stringify(p.itens), p.total, p.consultar, ip, agora, agora, p.telefone, mesa, p.taxa, p.km, chave, p.fone, p.bairro, p.lat, p.lon];

  if (!autor) {
    const falta = faltaContato(p);
    if (falta) return json({ erro: falta }, 400);
    const ip = await resumoIp(request.headers.get("CF-Connecting-IP") || "local");
    const recentes = await db.prepare("SELECT COUNT(*) AS n FROM pedidos WHERE ip = ? AND criado > ?").bind(ip, agora - 10 * 60e3).first("n");
    if (recentes >= 8) return json({ erro: "Muitos pedidos seguidos." }, 429);
    const codigo = codigoValido(b.codigo) ? b.codigo : codigoNovo();
    // Capacidade da cozinha: pausa/limites valem só para pedido novo do
    // site. Reenvio do mesmo código (toque duplo) e garçom/balcão passam.
    const jaExiste = await db.prepare("SELECT id, itens FROM pedidos WHERE codigo = ? AND origem = 'site' AND ip = ? AND status = 'novo'").bind(codigo, ip).first();
    if (!jaExiste) {
      const aj = await lerAjustes(env);
      const estado = await estadoCapacidade(db, aj.operacao, agora);
      if (!estado.aceitando) return json({ erro: estado.motivo, pausado: true }, 503);
    }
    // O mesmo código enviado de novo (cliente tocou duas vezes) só atualiza o pedido, enquanto ele ainda for novo.
    await db.prepare(`INSERT INTO pedidos (${CAMPOS}) VALUES (${MARCAS})
      ON CONFLICT(codigo) DO UPDATE SET cliente=excluded.cliente, telefone=excluded.telefone, modo=excluded.modo, endereco=excluded.endereco,
        pagamento=excluded.pagamento, troco=excluded.troco, obs=excluded.obs, itens=excluded.itens,
        total=excluded.total, consultar=excluded.consultar, taxa=excluded.taxa, km=excluded.km, fone=excluded.fone, bairro=excluded.bairro, lat=excluded.lat, lon=excluded.lon, atualizado=excluded.atualizado
      WHERE pedidos.status = 'novo' AND pedidos.origem = 'site' AND pedidos.ip = excluded.ip`)
      .bind(...valores(codigo, "site", "novo", ip, "", chaveValida(b.chave) ? b.chave : chaveNova())).run();
    // Reenvio que trocou os itens: marcas da cozinha recomeçam do zero.
    if (jaExiste && jaExiste.itens !== JSON.stringify(p.itens)) await limparMarcas(env, jaExiste.id).catch(() => {});
    return json({ ok: true, codigo });
  }

  const status = STATUS.includes(b.status) ? b.status : "novo";
  // "mesa": lançado pela tela do garçom (ou com número de mesa no painel). "manual": balcão/telefone.
  const origem = p.mesa ? "mesa" : "manual";
  for (let t = 0; t < 5; t++) {
    const codigo = codigoNovo();
    try {
      const r = await db.prepare(`INSERT INTO pedidos (${CAMPOS}) VALUES (${MARCAS}) RETURNING *`)
        .bind(...valores(codigo, origem, status, null, p.mesa, chaveNova())).first();
      // Pedido já anotado como finalizado também conta selo.
      const fidelidade = status === "finalizado" ? await seloDoPedido(env, r) : { ok: true };
      return json({ pedido: saida(r), ...(fidelidade.ok ? {} : { erroFidelidade: fidelidade.erro }) });
    } catch (e) {
      if (!/UNIQUE/i.test(String(e && e.message))) throw e;
    }
  }
  return json({ erro: "Tente de novo." }, 500);
}
