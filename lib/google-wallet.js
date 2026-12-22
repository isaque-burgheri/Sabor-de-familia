// Integração com a Google Wallet (etapa 2), sem biblioteca: WebCrypto para
// assinar os JWTs (RS256) e fetch para a API REST da Wallet.
//
// Segredos vêm do ambiente do Cloudflare (nunca do Git nem do chat):
//   GOOGLE_WALLET_ISSUER_ID, GOOGLE_WALLET_CLASS_SUFFIX,
//   GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL, GOOGLE_WALLET_PRIVATE_KEY
// Sem eles, walletConfigurado() é falso e o cartão segue só na web.
//
// GOOGLE_WALLET_API_BASE / GOOGLE_WALLET_TOKEN_URL só existem para teste
// local com servidor simulado; em produção não devem ser definidos.

const API_PADRAO = "https://walletobjects.googleapis.com/walletobjects/v1";
const TOKEN_PADRAO = "https://oauth2.googleapis.com/token";
const ESCOPO = "https://www.googleapis.com/auth/wallet_object.issuer";
// Identidade (nome, site, logo, foto, cor) vem da config central.
import "../site/loja.js";
const LOJA = globalThis.LOJA;
const SITE = LOJA.siteUrl;
// GOOGLE_WALLET_LOGO_URL continua existindo como override opcional da logo.
const LOGO_PADRAO = SITE + LOJA.logo;
const HERO_PADRAO = SITE + LOJA.hero;
const COR = LOJA.cores.marrom;

export function walletConfigurado(env) {
  return !!(env && env.GOOGLE_WALLET_ISSUER_ID && env.GOOGLE_WALLET_CLASS_SUFFIX &&
    env.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL && env.GOOGLE_WALLET_PRIVATE_KEY);
}

function apiBase(env) { return String(env.GOOGLE_WALLET_API_BASE || API_PADRAO).replace(/\/$/, ""); }
function tokenUrl(env) { return env.GOOGLE_WALLET_TOKEN_URL || TOKEN_PADRAO; }
export function classeId(env) { return env.GOOGLE_WALLET_ISSUER_ID + "." + env.GOOGLE_WALLET_CLASS_SUFFIX; }
// ID determinístico por cliente, nunca o telefone.
export function objetoId(env, codigo) {
  return env.GOOGLE_WALLET_ISSUER_ID + ".tm_" + String(codigo || "").toLowerCase();
}

function b64url(bytes) {
  let s = "";
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlTexto(texto) { return b64url(new TextEncoder().encode(texto)); }

let chaveCache = null;
async function chavePrivada(env) {
  const pem = String(env.GOOGLE_WALLET_PRIVATE_KEY || "").replace(/\\n/g, "\n");
  if (chaveCache && chaveCache.pem === pem) return chaveCache.chave;
  const corpo = pem.replace(/-----BEGIN [^-]+-----/g, "").replace(/-----END [^-]+-----/g, "").replace(/\s/g, "");
  if (!corpo) throw new Error("GOOGLE_WALLET_PRIVATE_KEY vazia ou inválida.");
  const der = Uint8Array.from(atob(corpo), (c) => c.charCodeAt(0));
  const chave = await crypto.subtle.importKey(
    "pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]
  );
  chaveCache = { pem, chave };
  return chave;
}

// JWT RS256 assinado com a chave da conta de serviço.
export async function assinarJwt(env, claims) {
  const cabecalho = b64urlTexto(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const corpo = b64urlTexto(JSON.stringify(claims));
  const entrada = cabecalho + "." + corpo;
  const assinatura = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5", await chavePrivada(env), new TextEncoder().encode(entrada)
  );
  return entrada + "." + b64url(assinatura);
}

let tokenCache = null;
// Token OAuth2 da conta de serviço, reaproveitado enquanto válido.
export async function tokenAcesso(env, buscar = fetch) {
  const agora = Math.floor(Date.now() / 1000);
  if (tokenCache && tokenCache.email === env.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL &&
      tokenCache.expira > agora + 60) return tokenCache.token;
  const assertion = await assinarJwt(env, {
    iss: env.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL,
    scope: ESCOPO,
    aud: tokenUrl(env),
    iat: agora,
    exp: agora + 3600
  });
  const r = await buscar(tokenUrl(env), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    }).toString()
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) {
    throw new Error("Google recusou o token da conta de serviço (" + r.status + ")" +
      (j.error ? ": " + j.error : "") + ".");
  }
  tokenCache = {
    email: env.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL,
    token: j.access_token,
    expira: agora + (Number(j.expires_in) || 3600)
  };
  return tokenCache.token;
}

async function chamar(env, buscar, metodo, caminho, corpo) {
  const token = await tokenAcesso(env, buscar);
  const r = await buscar(apiBase(env) + caminho, {
    method: metodo,
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: corpo == null ? undefined : JSON.stringify(corpo)
  });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, ok: r.ok, corpo: j };
}
function erroApi(oque, r) {
  const msg = r.corpo && r.corpo.error && r.corpo.error.message;
  return new Error(oque + " falhou no Google (" + r.status + ")" + (msg ? ": " + msg : "") + ".");
}

function imagem(uri, descricao) {
  return {
    sourceUri: { uri },
    contentDescription: { defaultValue: { language: "pt-BR", value: descricao } }
  };
}
function regraTexto(regra) {
  if (!regra || !regra.premio) return "Junte selos a cada pedido finalizado e ganhe um prêmio da casa.";
  return "Junte " + regra.selos + " selos (1 por pedido finalizado" +
    (regra.minimo > 0 ? ", em pedidos a partir de R$ " + regra.minimo.toFixed(2).replace(".", ",") : "") +
    ") e ganhe: " + regra.premio + ". Resgate no balcão mostrando o código do cartão. Pedido cancelado estorna o selo.";
}

// A classe é igual para todos os clientes: nome, logo, cor, regra e links.
export function montarClasse(env, regra) {
  return {
    id: classeId(env),
    issuerName: LOJA.wallet.issuerName,
    programName: LOJA.wallet.programName,
    programLogo: imagem(env.GOOGLE_WALLET_LOGO_URL || LOGO_PADRAO, LOJA.wallet.logoAlt),
    heroImage: imagem(HERO_PADRAO, LOJA.heroAlt),
    hexBackgroundColor: COR,
    // underReview serve para o modo demo e para depois da publicação:
    // classe em draft não pode ter objetos.
    reviewStatus: "UNDER_REVIEW",
    accountNameLabel: "Cliente",
    accountIdLabel: "Código do cartão",
    textModulesData: [{ header: "Como funciona", body: regraTexto(regra), id: "regra" }],
    linksModuleData: {
      uris: [
        { uri: SITE + "/", description: "Cardápio e pedidos", id: "site" },
        { uri: SITE + "/fidelidade/", description: "Meu cartão fidelidade", id: "cartao" }
      ]
    }
  };
}

let classeCache = null;
// Garante a classe: cria se não existe, corrige os campos nossos se divergir.
export async function garantirClasse(env, regra, buscar = fetch) {
  const desejada = montarClasse(env, regra);
  const assinatura = JSON.stringify(desejada);
  if (classeCache && classeCache.assinatura === assinatura &&
      Date.now() - classeCache.quando < 10 * 60e3) return desejada;
  const caminho = "/loyaltyClass/" + encodeURIComponent(desejada.id);
  const atual = await chamar(env, buscar, "GET", caminho);
  if (atual.status === 404) {
    const criada = await chamar(env, buscar, "POST", "/loyaltyClass", desejada);
    if (!criada.ok) throw erroApi("Criar a classe do cartão", criada);
  } else if (!atual.ok) {
    throw erroApi("Consultar a classe do cartão", atual);
  } else {
    const c = atual.corpo || {};
    const divergiu = ["issuerName", "programName", "hexBackgroundColor", "accountNameLabel", "accountIdLabel"]
      .some((k) => c[k] !== desejada[k]) ||
      !c.programLogo || !c.programLogo.sourceUri ||
      c.programLogo.sourceUri.uri !== desejada.programLogo.sourceUri.uri ||
      !c.heroImage || !c.heroImage.sourceUri ||
      c.heroImage.sourceUri.uri !== desejada.heroImage.sourceUri.uri ||
      JSON.stringify(c.textModulesData || []) !== JSON.stringify(desejada.textModulesData) ||
      JSON.stringify((c.linksModuleData || {}).uris || []) !== JSON.stringify(desejada.linksModuleData.uris);
    if (divergiu) {
      const corrigida = await chamar(env, buscar, "PATCH", caminho, desejada);
      if (!corrigida.ok) throw erroApi("Atualizar a classe do cartão", corrigida);
    }
  }
  classeCache = { assinatura, quando: Date.now() };
  return desejada;
}

// O objeto é o cartão de um cliente: saldo, prêmio e código para o balcão.
export function montarObjeto(env, cliente, resumo, regra) {
  const liberado = resumo.premiosDisponiveis && resumo.premiosDisponiveis.length > 0;
  const progresso = !resumo.ativo
    ? "Você saiu do programa. Seus selos estão guardados se voltar."
    : resumo.faltam === 0
      ? "Cartão completo!"
      : "Você tem " + resumo.saldo + " de " + resumo.meta + " selos. " +
        (resumo.faltam === 1 ? "Falta só 1!" : "Faltam " + resumo.faltam + ".");
  return {
    id: objetoId(env, cliente.codigo),
    classId: classeId(env),
    state: resumo.ativo ? "ACTIVE" : "INACTIVE",
    accountName: resumo.primeiroNome || cliente.nome,
    accountId: cliente.codigo,
    loyaltyPoints: { label: "Selos", balance: { int: resumo.saldo } },
    barcode: { type: "QR_CODE", value: LOJA.wallet.prefixoCodigo + cliente.codigo, alternateText: cliente.codigo },
    textModulesData: [
      {
        header: liberado ? "Prêmio liberado" : "Seu prêmio",
        body: liberado
          ? resumo.premiosDisponiveis[0].descricao + " — mostre o código no balcão para resgatar."
          : (regra.premio ? "Com " + regra.selos + " selos: " + regra.premio + "." : "Prêmio a definir pela loja."),
        id: "premio"
      },
      { header: "Seus selos", body: progresso, id: "progresso" }
    ]
  };
}

// Garante o objeto do cliente com o saldo atual: cria se não existe,
// senão PATCH (nunca PUT parcial) com saldo, textos e estado.
export async function sincronizarObjeto(env, cliente, resumo, regra, buscar = fetch) {
  await garantirClasse(env, regra, buscar);
  const objeto = montarObjeto(env, cliente, resumo, regra);
  const caminho = "/loyaltyObject/" + encodeURIComponent(objeto.id);
  const atual = await chamar(env, buscar, "GET", caminho);
  if (atual.status === 404) {
    const criado = await chamar(env, buscar, "POST", "/loyaltyObject", objeto);
    if (!criado.ok) throw erroApi("Criar o cartão na Wallet", criado);
    return { criado: true, objeto };
  }
  if (!atual.ok) throw erroApi("Consultar o cartão na Wallet", atual);
  const atualizado = await chamar(env, buscar, "PATCH", caminho, objeto);
  if (!atualizado.ok) throw erroApi("Atualizar o cartão na Wallet", atualizado);
  return { criado: false, objeto };
}

// Link "Salvar no Google Wallet": garante classe e objeto com o saldo
// atual e assina o JWT que referencia o objeto já criado.
export async function linkSalvar(env, cliente, resumo, regra, origem, buscar = fetch) {
  await sincronizarObjeto(env, cliente, resumo, regra, buscar);
  const jwt = await assinarJwt(env, {
    iss: env.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL,
    aud: "google",
    typ: "savetowallet",
    iat: Math.floor(Date.now() / 1000),
    origins: origem ? [origem] : [],
    payload: {
      loyaltyObjects: [{ id: objetoId(env, cliente.codigo), classId: classeId(env) }]
    }
  });
  return "https://pay.google.com/gp/v/save/" + jwt;
}
