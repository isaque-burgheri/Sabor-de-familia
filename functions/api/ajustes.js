import { autorizado, json } from "../../lib/auth.js";
import { lerAjustes, banco } from "../../lib/pedidos.js";
import { normalizarOperacao, estadoCapacidade } from "../../lib/operacao.js";
import { enfileirarSyncTodos } from "../../lib/fidelidade.js";

// Público: o site precisa do Pix, do link de avaliação e do raio. Só o painel muda.
// Vai junto o estado da operação (aceitando pedido do site? fila? previsão?),
// para o site avisar antes de o cliente tentar enviar.
export async function onRequestGet({ env }) {
  const aj = await lerAjustes(env);
  let estado = { aceitando: true, motivo: "", fila: 0, previsaoPreparoMin: aj.operacao.preparoBaseMin };
  try { estado = await estadoCapacidade(await banco(env), aj.operacao); } catch (e) {}
  return json({ ...aj, estado });
}

function txt(v, max) { return String(v == null ? "" : v).trim().slice(0, max); }
// O Pix só aceita letras sem acento no nome e na cidade.
function semAcento(v, max) { return txt(v, 60).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 .-]/g, "").slice(0, max); }

export async function onRequestPut({ request, env }) {
  if (!await autorizado(request, env)) return json({ erro: "Entre de novo com a senha." }, 401);
  let b = {};
  try { b = await request.json(); } catch (e) { return json({ erro: "Dados inválidos." }, 400); }
  const atual = await lerAjustes(env);
  const chave = txt(b.pix && b.pix.chave, 77);
  // Regra do cartão fidelidade: quem não manda o campo mantém a atual.
  let fidelidade = atual.fidelidade;
  if (b.fidelidade && typeof b.fidelidade === "object") {
    const selos = Math.round(Number(b.fidelidade.selos));
    const minimo = Number(b.fidelidade.minimo);
    fidelidade = {
      ativo: !!b.fidelidade.ativo,
      selos: isFinite(selos) ? Math.max(2, Math.min(50, selos)) : atual.fidelidade.selos,
      premio: txt(b.fidelidade.premio, 120),
      minimo: isFinite(minimo) ? Math.max(0, Math.min(10000, Math.round(minimo * 100) / 100)) : 0
    };
    if (fidelidade.ativo && !fidelidade.premio) return json({ erro: "Para ligar o cartão fidelidade, escreva qual é o prêmio." }, 400);
  }
  const novo = {
    pix: {
      chave: chave || atual.pix.chave,
      nome: semAcento(b.pix && b.pix.nome, 25) || atual.pix.nome,
      cidade: semAcento(b.pix && b.pix.cidade, 15) || atual.pix.cidade,
      exemplo: chave ? /exemplo|\.invalid$/i.test(chave) : atual.pix.exemplo
    },
    avaliacao: b.avaliacao == null ? atual.avaliacao : (/^https:\/\/[^\s]+$/.test(txt(b.avaliacao, 300)) ? txt(b.avaliacao, 300) : ""),
    raioKm: Math.max(1, Math.min(50, Math.round(Number(b.raioKm) * 10) / 10 || atual.raioKm)),
    fidelidade,
    // Cozinha/delivery: quem não manda o campo mantém o atual.
    operacao: normalizarOperacao(b.operacao, atual.operacao)
  };
  await env.DADOS.put("ajustes", JSON.stringify(novo));
  // A regra aparece no cartão da Wallet: quem já salvou recebe o texto novo.
  // Falha aqui não desfaz o ajuste; fica pendente para reprocessar no painel.
  if (JSON.stringify(atual.fidelidade) !== JSON.stringify(novo.fidelidade)) {
    await enfileirarSyncTodos(env, "regra").catch(() => {});
  }
  return json(novo);
}
