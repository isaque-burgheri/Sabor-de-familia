// Cartão fidelidade: participantes, selos e prêmios no D1 (fonte da verdade).
// Etapa 1: cartão web em /fidelidade. Etapa 2: o mesmo saldo espelhado na
// Google Wallet, sincronizado pela fila wallet_sync (ver lib/google-wallet.js).
import { banco, foneDe, chaveNova, lerAjustes } from "./pedidos.js";
import { walletConfigurado, sincronizarObjeto } from "./google-wallet.js";

let pronto = null;
export function bancoFidelidade(env) {
  if (!pronto) {
    pronto = banco(env).then((db) => db.batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS fidelidade_clientes (
        fone TEXT PRIMARY KEY,
        nome TEXT NOT NULL,
        codigo TEXT UNIQUE NOT NULL,
        chave TEXT NOT NULL,
        aceite_em INTEGER NOT NULL,
        saiu_em INTEGER,
        ip TEXT,
        criado INTEGER NOT NULL,
        atualizado INTEGER NOT NULL)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS fidelidade_selos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        fone TEXT NOT NULL,
        pedido_id INTEGER UNIQUE,
        origem TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'ativo',
        premio_id INTEGER,
        motivo TEXT,
        criado INTEGER NOT NULL,
        atualizado INTEGER NOT NULL)`),
      db.prepare("CREATE INDEX IF NOT EXISTS fidelidade_selos_fone ON fidelidade_selos(fone, status)"),
      db.prepare(`CREATE TABLE IF NOT EXISTS fidelidade_premios (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        fone TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'disponivel',
        descricao TEXT NOT NULL,
        selos INTEGER NOT NULL,
        criado INTEGER NOT NULL,
        resgatado_em INTEGER,
        resgatado_por TEXT,
        atualizado INTEGER NOT NULL)`),
      db.prepare("CREATE INDEX IF NOT EXISTS fidelidade_premios_fone ON fidelidade_premios(fone, status)"),
      db.prepare(`CREATE TABLE IF NOT EXISTS fidelidade_erros (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        contexto TEXT NOT NULL,
        fone TEXT,
        pedido_id INTEGER,
        erro TEXT NOT NULL,
        criado INTEGER NOT NULL)`),
      // Fila de sincronização com a Google Wallet (etapa 2).
      db.prepare(`CREATE TABLE IF NOT EXISTS wallet_sync (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        fone TEXT NOT NULL,
        motivo TEXT NOT NULL,
        tentativas INTEGER NOT NULL DEFAULT 0,
        ultimo_erro TEXT,
        criado INTEGER NOT NULL,
        concluido_em INTEGER)`)
    ]).then(() => db.prepare("ALTER TABLE fidelidade_clientes ADD COLUMN wallet_em INTEGER").run()
      .catch((e) => { if (!/duplicate column/i.test(String(e && e.message))) throw e; }))
      .then(() => db)).catch((e) => { pronto = null; throw e; });
  }
  return pronto;
}

// Regra do programa, guardada nos ajustes (KV). Nasce desligado: só liga
// quando a dona validar selos e prêmio no painel.
export function regraDe(ajustes) {
  const f = (ajustes && ajustes.fidelidade) || {};
  const selos = Math.round(Number(f.selos));
  const minimo = Number(f.minimo);
  return {
    ativo: !!f.ativo,
    selos: isFinite(selos) ? Math.max(2, Math.min(50, selos)) : 8,
    premio: String(f.premio || "").trim().slice(0, 120),
    minimo: isFinite(minimo) ? Math.max(0, Math.min(10000, Math.round(minimo * 100) / 100)) : 0
  };
}
export async function lerRegra(env) { return regraDe(await lerAjustes(env)); }

const LETRAS = "ACDEFHJKMNPRTUVWXY34679";
export function codigoClienteNovo() {
  let s = "";
  for (const x of crypto.getRandomValues(new Uint8Array(6))) s += LETRAS[x % LETRAS.length];
  return s;
}
export function codigoClienteValido(c) { return typeof c === "string" && /^[A-Z0-9]{6}$/.test(c); }
// Aceita o código puro, com prefixo do QR ("TMF:ABC123") ou minúsculas.
export function limparCodigoCliente(v) {
  const c = String(v || "").trim().toUpperCase().replace(/^TMF[:\-]?/, "").replace(/[^A-Z0-9]/g, "");
  return codigoClienteValido(c) ? c : "";
}
export function chaveCartaoNova() { return chaveNova() + chaveNova(); }
export function chaveCartaoValida(k) { return typeof k === "string" && /^[a-z0-9]{16}$/.test(k); }

export async function clientePorFone(db, fone) {
  return db.prepare("SELECT * FROM fidelidade_clientes WHERE fone = ?").bind(fone).first();
}
export async function clientePorCodigo(db, codigo) {
  return db.prepare("SELECT * FROM fidelidade_clientes WHERE codigo = ?").bind(codigo).first();
}
// Busca do painel: telefone (com ou sem formatação) ou código do cartão.
export async function buscarCliente(db, q) {
  const codigo = limparCodigoCliente(q);
  if (codigo) {
    const porCodigo = await clientePorCodigo(db, codigo);
    if (porCodigo) return porCodigo;
  }
  const fone = foneDe(q);
  if (fone.length >= 10) return clientePorFone(db, fone);
  return null;
}

export async function saldoDe(db, fone) {
  const r = await db.prepare("SELECT COUNT(*) AS n FROM fidelidade_selos WHERE fone = ? AND status = 'ativo'").bind(fone).first();
  return r ? r.n : 0;
}

export async function resumoCliente(db, cliente, regra) {
  const saldo = await saldoDe(db, cliente.fone);
  const premios = await db.prepare(
    "SELECT id, status, descricao, selos, criado, resgatado_em FROM fidelidade_premios WHERE fone = ? ORDER BY criado DESC LIMIT 10"
  ).bind(cliente.fone).all();
  const selos = await db.prepare(
    "SELECT id, pedido_id, origem, status, motivo, criado FROM fidelidade_selos WHERE fone = ? ORDER BY criado DESC, id DESC LIMIT 20"
  ).bind(cliente.fone).all();
  const disponiveis = premios.results.filter((p) => p.status === "disponivel");
  return {
    nome: cliente.nome,
    primeiroNome: String(cliente.nome || "").split(" ")[0],
    fone: cliente.fone,
    codigo: cliente.codigo,
    ativo: !cliente.saiu_em,
    saldo,
    meta: regra.selos,
    faltam: Math.max(0, regra.selos - saldo),
    premio: regra.premio,
    premiosDisponiveis: disponiveis,
    premios: premios.results,
    historico: selos.results
  };
}

// Completou o ciclo: consome exatamente a quantidade da regra (o excedente
// fica para o próximo ciclo) e cria o prêmio uma única vez por ciclo.
export async function avaliarPremios(db, fone, regra) {
  if (!regra.premio) return 0;
  let criados = 0;
  for (let volta = 0; volta < 10; volta++) {
    const saldo = await saldoDe(db, fone);
    if (saldo < regra.selos) break;
    const agora = Date.now();
    const premio = await db.prepare(
      "INSERT INTO fidelidade_premios (fone, status, descricao, selos, criado, atualizado) VALUES (?, 'disponivel', ?, ?, ?, ?) RETURNING id"
    ).bind(fone, regra.premio, regra.selos, agora, agora).first();
    const usados = await db.prepare(
      `UPDATE fidelidade_selos SET status = 'usado', premio_id = ?, atualizado = ?
       WHERE id IN (SELECT id FROM fidelidade_selos WHERE fone = ? AND status = 'ativo' ORDER BY criado, id LIMIT ?)`
    ).bind(premio.id, agora, fone, regra.selos).run();
    if (!usados.meta || usados.meta.changes < regra.selos) {
      // Não consumiu o ciclo inteiro (corrida rara): desfaz o prêmio.
      await db.prepare("UPDATE fidelidade_selos SET status = 'ativo', premio_id = NULL, atualizado = ? WHERE premio_id = ?").bind(Date.now(), premio.id).run();
      await db.prepare("DELETE FROM fidelidade_premios WHERE id = ?").bind(premio.id).run();
      break;
    }
    criados++;
  }
  return criados;
}

async function registrarErro(env, contexto, fone, pedidoId, erro) {
  try {
    const db = await bancoFidelidade(env);
    await db.prepare("INSERT INTO fidelidade_erros (contexto, fone, pedido_id, erro, criado) VALUES (?, ?, ?, ?, ?)")
      .bind(contexto, fone || null, pedidoId || null, String(erro && erro.message || erro).slice(0, 300), Date.now()).run();
  } catch (e) { /* nem o registro do erro pode derrubar o pedido */ }
}

const ORIGENS = ["site", "manual", "mesa"];

// Pedido finalizado vira selo, uma vez só (pedido_id único). Se o pedido
// tinha sido cancelado e voltou a finalizar, o selo estornado reativa.
// Nunca lança: falha aqui não pode derrubar a atualização do pedido.
export async function seloDoPedido(env, pedido) {
  try {
    if (!pedido || pedido.status !== "finalizado") return { ok: true, selo: false };
    const regra = await lerRegra(env);
    if (!regra.ativo || !regra.premio) return { ok: true, selo: false, motivo: "programa-inativo" };
    const fone = foneDe(pedido.fone || pedido.telefone);
    if (fone.length < 10 || fone.length > 11) return { ok: true, selo: false, motivo: "sem-telefone" };
    if (!ORIGENS.includes(pedido.origem)) return { ok: true, selo: false, motivo: "origem" };
    if (Number(pedido.total || 0) < regra.minimo) return { ok: true, selo: false, motivo: "abaixo-do-minimo" };
    const db = await bancoFidelidade(env);
    const cliente = await clientePorFone(db, fone);
    if (!cliente || cliente.saiu_em) return { ok: true, selo: false, motivo: "nao-participa" };
    const agora = Date.now();
    const existente = await db.prepare("SELECT * FROM fidelidade_selos WHERE pedido_id = ?").bind(pedido.id).first();
    if (existente) {
      if (existente.status !== "estornado") return { ok: true, selo: false, motivo: "ja-contou" };
      await db.prepare("UPDATE fidelidade_selos SET status = 'ativo', premio_id = NULL, fone = ?, motivo = ?, atualizado = ? WHERE id = ?")
        .bind(fone, "Pedido finalizado de novo", agora, existente.id).run();
    } else {
      const r = await db.prepare(
        "INSERT INTO fidelidade_selos (fone, pedido_id, origem, status, motivo, criado, atualizado) VALUES (?, ?, 'pedido', 'ativo', ?, ?, ?) ON CONFLICT(pedido_id) DO NOTHING"
      ).bind(fone, pedido.id, "Pedido #" + (pedido.codigo || pedido.id), agora, agora).run();
      if (!r.meta || !r.meta.changes) return { ok: true, selo: false, motivo: "ja-contou" };
    }
    const premios = await avaliarPremios(db, fone, regra);
    await enfileirarSync(env, fone, premios ? "premio-liberado" : "selo");
    return { ok: true, selo: true, premios };
  } catch (e) {
    await registrarErro(env, "selo-do-pedido", pedido && foneDe(pedido.fone || pedido.telefone), pedido && pedido.id, e);
    return { ok: false, erro: "O pedido foi atualizado, mas o selo de fidelidade falhou. Confira na tela Fidelidade do painel." };
  }
}

// Cancelamento estorna o selo do pedido. Se ele já tinha completado um
// prêmio ainda não resgatado, o prêmio é cancelado e os outros selos do
// ciclo voltam ao saldo. Prêmio já resgatado não se desfaz.
export async function estornarSeloDoPedido(env, pedido) {
  try {
    if (!pedido) return { ok: true };
    const db = await bancoFidelidade(env);
    const selo = await db.prepare("SELECT * FROM fidelidade_selos WHERE pedido_id = ?").bind(pedido.id).first();
    if (!selo || selo.status === "estornado") return { ok: true };
    const agora = Date.now();
    if (selo.status === "usado" && selo.premio_id) {
      const premio = await db.prepare("SELECT * FROM fidelidade_premios WHERE id = ?").bind(selo.premio_id).first();
      if (premio && premio.status === "disponivel") {
        await db.batch([
          db.prepare("UPDATE fidelidade_premios SET status = 'cancelado', atualizado = ? WHERE id = ?").bind(agora, premio.id),
          db.prepare("UPDATE fidelidade_selos SET status = 'ativo', premio_id = NULL, atualizado = ? WHERE premio_id = ? AND id != ?").bind(agora, premio.id, selo.id),
          db.prepare("UPDATE fidelidade_selos SET status = 'estornado', premio_id = NULL, motivo = ?, atualizado = ? WHERE id = ?")
            .bind("Pedido cancelado; prêmio do ciclo cancelado", agora, selo.id)
        ]);
        const regra = await lerRegra(env);
        if (regra.ativo) await avaliarPremios(db, selo.fone, regra);
        await enfileirarSync(env, selo.fone, "estorno");
        return { ok: true, estornado: true, premioCancelado: true };
      }
    }
    await db.prepare("UPDATE fidelidade_selos SET status = 'estornado', motivo = ?, atualizado = ? WHERE id = ?")
      .bind(selo.status === "usado" ? "Pedido cancelado depois do resgate do prêmio" : "Pedido cancelado", agora, selo.id).run();
    await enfileirarSync(env, selo.fone, "estorno");
    return { ok: true, estornado: true };
  } catch (e) {
    await registrarErro(env, "estorno-do-pedido", pedido && foneDe(pedido.fone || pedido.telefone), pedido && pedido.id, e);
    return { ok: false, erro: "O pedido foi atualizado, mas o estorno do selo falhou. Confira na tela Fidelidade do painel." };
  }
}

// Ajuste manual do painel: delta positivo dá selos, negativo tira selos
// ativos (nunca deixa saldo negativo). Motivo é obrigatório.
export async function ajustarSelos(env, cliente, delta, motivo) {
  const db = await bancoFidelidade(env);
  const regra = await lerRegra(env);
  const agora = Date.now();
  if (delta > 0) {
    const stmts = [];
    for (let i = 0; i < delta; i++) {
      stmts.push(db.prepare(
        "INSERT INTO fidelidade_selos (fone, pedido_id, origem, status, motivo, criado, atualizado) VALUES (?, NULL, 'manual', 'ativo', ?, ?, ?)"
      ).bind(cliente.fone, motivo, agora, agora));
    }
    await db.batch(stmts);
  } else {
    const tirar = -delta;
    const saldo = await saldoDe(db, cliente.fone);
    if (tirar > saldo) return { erro: "O cliente só tem " + saldo + " selo(s) no saldo." };
    await db.prepare(
      `UPDATE fidelidade_selos SET status = 'estornado', motivo = ?, atualizado = ?
       WHERE id IN (SELECT id FROM fidelidade_selos WHERE fone = ? AND status = 'ativo' ORDER BY criado DESC, id DESC LIMIT ?)`
    ).bind(motivo, agora, cliente.fone, tirar).run();
  }
  const premios = regra.ativo ? await avaliarPremios(db, cliente.fone, regra) : 0;
  await enfileirarSync(env, cliente.fone, premios ? "premio-liberado" : "ajuste");
  return { ok: true, premios, resumo: await resumoCliente(db, cliente, regra) };
}

// Resgate no painel: prêmio disponível mais antigo do cliente, uma vez só.
export async function resgatarPremio(env, cliente, quem) {
  const db = await bancoFidelidade(env);
  const regra = await lerRegra(env);
  const premio = await db.prepare(
    "SELECT * FROM fidelidade_premios WHERE fone = ? AND status = 'disponivel' ORDER BY criado, id LIMIT 1"
  ).bind(cliente.fone).first();
  if (!premio) return { erro: "Este cliente não tem prêmio disponível para resgatar." };
  const agora = Date.now();
  const r = await db.prepare(
    "UPDATE fidelidade_premios SET status = 'resgatado', resgatado_em = ?, resgatado_por = ?, atualizado = ? WHERE id = ? AND status = 'disponivel'"
  ).bind(agora, quem || "painel", agora, premio.id).run();
  if (!r.meta || !r.meta.changes) return { erro: "Este prêmio já foi resgatado." };
  await enfileirarSync(env, cliente.fone, "resgate");
  return { ok: true, premio: { ...premio, status: "resgatado", resgatado_em: agora }, resumo: await resumoCliente(db, cliente, regra) };
}

// --- Sincronização com a Google Wallet (etapa 2) ---
// Só sincroniza quem já pediu para salvar o cartão (wallet_em preenchido
// pelo endpoint /api/fidelidade/wallet): antes disso não há cartão na
// carteira para atualizar, e ao salvar o saldo já nasce certo. Sem os
// segredos do Google, nada aqui faz nada e o cartão web segue igual.
// Falha de sincronização nunca perde selo nem derruba pedido/resgate:
// fica pendente em wallet_sync, visível no painel, para reprocessar.

export async function tentarSyncCliente(env, fone) {
  if (!walletConfigurado(env)) return { ok: true, configurado: false };
  const db = await bancoFidelidade(env);
  const cliente = await clientePorFone(db, fone);
  if (!cliente || !cliente.wallet_em) return { ok: true, semWallet: true };
  try {
    const regra = await lerRegra(env);
    const resumo = await resumoCliente(db, cliente, regra);
    await sincronizarObjeto(env, cliente, resumo, regra);
    await db.prepare("UPDATE wallet_sync SET concluido_em = ? WHERE fone = ? AND concluido_em IS NULL")
      .bind(Date.now(), fone).run();
    return { ok: true, sincronizado: true };
  } catch (e) {
    const erro = String(e && e.message || e).slice(0, 300);
    await db.prepare(
      "UPDATE wallet_sync SET tentativas = tentativas + 1, ultimo_erro = ? WHERE fone = ? AND concluido_em IS NULL"
    ).bind(erro, fone).run();
    return { ok: false, erro };
  }
}

// Enfileira (coalescendo: uma pendência por cliente) e já tenta sincronizar.
export async function enfileirarSync(env, fone, motivo) {
  try {
    if (!walletConfigurado(env) || !fone) return { ok: true, configurado: walletConfigurado(env) };
    const db = await bancoFidelidade(env);
    const cliente = await clientePorFone(db, fone);
    if (!cliente || !cliente.wallet_em) return { ok: true, semWallet: true };
    const pendente = await db.prepare(
      "SELECT id FROM wallet_sync WHERE fone = ? AND concluido_em IS NULL LIMIT 1"
    ).bind(fone).first();
    if (pendente) {
      await db.prepare("UPDATE wallet_sync SET motivo = ? WHERE id = ?").bind(motivo, pendente.id).run();
    } else {
      await db.prepare("INSERT INTO wallet_sync (fone, motivo, criado) VALUES (?, ?, ?)")
        .bind(fone, motivo, Date.now()).run();
    }
    return await tentarSyncCliente(env, fone);
  } catch (e) {
    // Nem a fila pode derrubar o pedido/resgate que a chamou.
    await registrarErro(env, "wallet-sync", fone, null, e);
    return { ok: false, erro: String(e && e.message || e) };
  }
}

// Regra mudou (textos do cartão mudam para todos): enfileira quem tem Wallet.
export async function enfileirarSyncTodos(env, motivo) {
  if (!walletConfigurado(env)) return { ok: true, configurado: false, clientes: 0 };
  const db = await bancoFidelidade(env);
  const { results } = await db.prepare(
    "SELECT fone FROM fidelidade_clientes WHERE wallet_em IS NOT NULL"
  ).all();
  let falhas = 0;
  for (const r of results) {
    const s = await enfileirarSync(env, r.fone, motivo);
    if (!s.ok) falhas++;
  }
  return { ok: falhas === 0, clientes: results.length, falhas };
}

// Botão do painel: tenta de novo as pendências (uma por cliente).
export async function reprocessarSync(env, limite = 50) {
  if (!walletConfigurado(env)) return { configurado: false, tentados: 0, sincronizados: 0, falhas: 0 };
  const db = await bancoFidelidade(env);
  const { results } = await db.prepare(
    "SELECT DISTINCT fone FROM wallet_sync WHERE concluido_em IS NULL LIMIT ?"
  ).bind(limite).all();
  let sincronizados = 0, falhas = 0;
  for (const r of results) {
    const s = await tentarSyncCliente(env, r.fone);
    if (s.ok) sincronizados++; else falhas++;
  }
  return { configurado: true, tentados: results.length, sincronizados, falhas };
}

// Estado da integração para o painel, sem mostrar segredo nenhum.
export async function estadoWallet(env) {
  const db = await bancoFidelidade(env);
  const pendentes = await db.prepare(
    "SELECT COUNT(DISTINCT fone) AS n FROM wallet_sync WHERE concluido_em IS NULL"
  ).first();
  const comWallet = await db.prepare(
    "SELECT COUNT(*) AS n FROM fidelidade_clientes WHERE wallet_em IS NOT NULL"
  ).first();
  const ultimas = await db.prepare(
    `SELECT w.motivo, w.tentativas, w.ultimo_erro, w.criado, c.codigo
     FROM wallet_sync w LEFT JOIN fidelidade_clientes c ON c.fone = w.fone
     WHERE w.concluido_em IS NULL ORDER BY w.criado DESC LIMIT 5`
  ).all();
  return {
    configurado: walletConfigurado(env),
    clientesComWallet: comWallet ? comWallet.n : 0,
    pendentes: pendentes ? pendentes.n : 0,
    pendencias: ultimas.results
  };
}
