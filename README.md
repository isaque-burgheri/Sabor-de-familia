# Sabor de Família

Site de pedidos e sistema da lanchonete/marmitex **Sabor de Família** — Rua Wilson Fernando São Carvalho, 22, Conjunto Habitacional Sítio Conceição, São Paulo/SP, 08473-000. WhatsApp de pedidos: (11) 97957-2160. Horário: segunda a sábado, 09:30–20:00; domingo fechado.

> **Estado:** repo replicado do sistema do Restaurante Tia Moça em 2026-12-22, ainda **não publicado**. Cardápio inicial transcrito de foto de ~5 anos atrás — **preços a confirmar com o dono** antes de divulgar. Sem logo oficial por enquanto (placeholder "SF" em `site/media/logo.svg`).

O cliente monta o pedido no site e envia pelo WhatsApp. O pedido cai no quadro da cozinha/painel. Mesmas decisões do sistema original: sem iFood, sem IA de atendimento no WhatsApp, cartão fidelidade web + Google Wallet (iPhone usa o cartão web), fidelidade nasce **inativa** com regra padrão configurável no painel, cozinha por estação e delivery organizado nascem **desligados/neutros**.

## O que tem

- **Cliente:** cardápio por categorias (lanches/salgados e marmitex, com estações próprias na cozinha), taxa de entrega por km, Pix com QR Code, acompanhamento do pedido por link, cartão fidelidade em `/fidelidade` (selo automático ao finalizar pedido, estorno ao cancelar, resgate no balcão; Google Wallet no Android quando o emissor próprio estiver configurado).
- **Loja (`/painel`, com senha):** quadro de comandas, caixa/relatório, editor do cardápio (preços, esgotado, estação de cada item), ajustes (Pix, avaliação, raio, pausa/limites de pico, taxa de pico), fidelidade (regra, resgate, ajuste manual com motivo, sincronização Wallet).
- **Equipe:** `/cozinha` por estação, `/garcom` por mesa, `/motoboy` por link próprio com rota sugerida.

## Como é feito

Cloudflare Pages + Pages Functions (`functions/api`), D1 (pedidos/fidelidade), KV (cardápio/fotos/ajustes), OpenStreetMap/ViaCEP para endereço e distância, Google Wallet API própria em `lib/google-wallet.js`. Identidade da loja num arquivo só: [`site/loja.js`](site/loja.js).

```
site/            páginas: site, painel, cozinha, garcom, motoboy, pedido, fidelidade
site/loja.js     CONFIGURAÇÃO CENTRAL da loja
site/cardapio.json  cardápio inicial (depois vale o editor do painel/KV)
functions/api/   API
lib/             regras compartilhadas
```

## Rodar local

```bash
npm install
echo SENHA=uma-senha-de-teste > .dev.vars
npm run dev      # http://localhost:8788
```

## Checklist para colocar no ar (nada disso foi feito ainda)

1. [ ] Confirmar cardápio e preços atuais com o dono; logo oficial se houver (PNG quadrado 1350×1350 em `site/media/`, ajustar `logo`/`hero` em `site/loja.js`).
2. [ ] Criar infraestrutura **própria** no Cloudflare: projeto Pages `sabor-de-familia`, banco D1 `sabor-de-familia-pedidos` e namespace KV novos; trocar os ids placeholder em `wrangler.toml`. **Nunca** compartilhar D1/KV/segredos/senha/dados com outro restaurante.
3. [ ] Definir o segredo `SENHA` do painel no projeto novo (`definir-senha.ps1` ou `wrangler pages secret put SENHA --project-name sabor-de-familia`).
4. [ ] Secrets do GitHub Actions para deploy automático: `CLOUDFLARE_API_TOKEN` (Cloudflare Pages: Edit) e `CLOUDFLARE_ACCOUNT_ID` em Settings → Secrets and variables → Actions. Sem eles o workflow falha sem publicar. Merge na `main` publica — só mergear com aprovação do Isaque.
5. [ ] Primeiro deploy e teste completo: pedido pelo site, painel, cozinha, garçom, motoboy, acompanhamento.
6. [ ] Ajustes no painel: Pix da loja, link de avaliação do Google, raio de entrega; regra do cartão fidelidade validada com o dono (selos/prêmio/mínimo) antes de ligar o programa.
7. [ ] Google Wallet **próprio**: emissor no Google Pay & Wallet Console, projeto Google Cloud com a API ativada, conta de serviço como Desenvolvedora no emissor e segredos `GOOGLE_WALLET_ISSUER_ID`, `GOOGLE_WALLET_CLASS_SUFFIX` (ex.: `fidelidade_sabor_de_familia`), `GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_WALLET_PRIVATE_KEY` no Cloudflare. Nunca usar o emissor de outro cliente.
8. [ ] Teste em modo demo no celular da conta dona do emissor (salvar cartão, selo, prêmio, resgate, estorno), solicitar publicação ao Google e aguardar aprovação.
9. [ ] QR do balcão apontando para `https://sabor-de-familia.pages.dev/fidelidade/` (ajustar `siteUrl` em `site/loja.js` se o domínio final for outro).

Guia de uso para a loja: [COMO-ATUALIZAR-O-CARDAPIO.md](COMO-ATUALIZAR-O-CARDAPIO.md).
