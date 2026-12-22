import { json } from "../../../lib/auth.js";
import { bancoFidelidade, lerRegra, clientePorCodigo, resumoCliente, limparCodigoCliente, chaveCartaoValida } from "../../../lib/fidelidade.js";
import { walletConfigurado, linkSalvar } from "../../../lib/google-wallet.js";

// "Salvar no Google Wallet": mesmo acesso do cartão web (código + chave do
// link). Garante classe e objeto com o saldo atual e devolve o link de
// salvar assinado. Sem os segredos do Google, responde erro tratado e o
// cartão web continua funcionando igual.
const tentativas = new Map(); // por código, só neste isolate: freio simples

export async function onRequestPost({ request, env }) {
  const u = new URL(request.url);
  const codigo = limparCodigoCliente(u.searchParams.get("c"));
  const chave = u.searchParams.get("k") || "";
  if (!codigo || !chaveCartaoValida(chave)) return json({ erro: "Link do cartão inválido." }, 404);
  const db = await bancoFidelidade(env);
  const cliente = await clientePorCodigo(db, codigo);
  if (!cliente || cliente.chave !== chave) return json({ erro: "Link do cartão inválido." }, 404);
  if (!walletConfigurado(env)) {
    return json({
      erro: "Salvar na carteira do celular ainda não está disponível. Seu cartão continua valendo por esta página.",
      codigo: "wallet-nao-configurado"
    }, 503);
  }
  const agora = Date.now();
  const recentes = (tentativas.get(codigo) || []).filter((t) => agora - t < 60e3);
  if (recentes.length >= 10) return json({ erro: "Muitas tentativas seguidas. Tente de novo daqui a pouco." }, 429);
  recentes.push(agora);
  tentativas.set(codigo, recentes);

  try {
    const regra = await lerRegra(env);
    const resumo = await resumoCliente(db, cliente, regra);
    const saveUrl = await linkSalvar(env, cliente, resumo, regra, u.origin);
    // Marca que este cliente tem (ou vai ter) o cartão na Wallet: daqui em
    // diante cada mudança de saldo sincroniza, e pendências antigas fecham.
    await db.batch([
      db.prepare("UPDATE fidelidade_clientes SET wallet_em = COALESCE(wallet_em, ?), atualizado = ? WHERE fone = ?")
        .bind(agora, agora, cliente.fone),
      db.prepare("UPDATE wallet_sync SET concluido_em = ? WHERE fone = ? AND concluido_em IS NULL")
        .bind(agora, cliente.fone)
    ]);
    return json({ ok: true, saveUrl });
  } catch (e) {
    return json({
      erro: "Não deu para falar com o Google agora. Seu saldo está guardado aqui; tente salvar de novo daqui a pouco.",
      codigo: "wallet-falhou"
    }, 502);
  }
}
