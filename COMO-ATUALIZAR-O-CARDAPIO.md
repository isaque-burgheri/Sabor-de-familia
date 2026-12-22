# Como atualizar o cardápio do site

Site: https://sabor-de-familia.pages.dev
Painel: https://sabor-de-familia.pages.dev/painel

Funciona no notebook e no celular. Salve o endereço do painel nos favoritos.

## Entrar
1. Abra o painel.
2. Digite a senha e toque em **Entrar**. Ela fica lembrada por 30 dias nesse aparelho.

No alto há duas telas: **Pedidos** e **Cardápio**.

## Pedidos (quadro de comandas)
O quadro tem quatro colunas: **Novos → Na chapa → Pronto / saiu → Finalizados**.

- **Pedido pelo site:** quando o cliente envia o pedido pelo WhatsApp do site, ele aparece sozinho em **Novos** com a etiqueta laranja **SITE**, e o painel toca um aviso. O código (ex.: **#K7P2**) é o mesmo que vem no começo da mensagem do WhatsApp. Confira se a mensagem chegou antes de começar. Se não chegou, toque em **Cancelar**.
- **Pedido no balcão ou por telefone:** toque em **+ Novo pedido**, escolha os itens e salve. Para taxa de entrega ou algo fora do cardápio, escolha **Outro** e digite o nome e o preço.
- **Mudar de etapa:** use o botão laranja do cartão (**Começar preparo → Pronto → Finalizar**) ou, no notebook, arraste o cartão para outra coluna. A seta **←** volta uma etapa.
- **Contato:** o nome é sempre obrigatório. O telefone com DDD é obrigatório para entrega e retirada, e opcional para comer no local. No cartão, toque no telefone para ligar ou em **WhatsApp** para abrir a conversa com o cliente.
- **Editar:** corrige itens, contato, endereço ou pagamento de um pedido.
- O cartão fica com o tempo em vermelho quando passa de 30 minutos.
- **Finalizados** mostra os pedidos do dia e o total vendido. No dia seguinte o quadro começa limpo.
- O quadro se atualiza sozinho a cada 10 segundos. Deixe o painel aberto no notebook durante o expediente, com o som ligado.

As cores mostram de onde veio cada pedido: **laranja** é do site, **azul** foi lançado no salão pelo garçom e **marrom** foi anotado no balcão ou por telefone.

## Tela do garçom (celular)
Endereço: https://sabor-de-familia.pages.dev/garcom (mesma senha do painel). No celular, use "Adicionar à tela inicial" para abrir como um aplicativo.

1. **Mesa:** toque no botão azul e escolha o número. Dá para alternar entre mesas: o que foi lançado e não enviado fica guardado em cada uma.
2. **Pessoas:** toque em **+ Pessoa** para cada cliente. Os itens vão para a pessoa marcada. Toque de novo nela para pôr o nome (ex.: "Ana", "camisa azul"). Use **🍟 Para a mesa** para o que é dividido, como a batata.
3. **Lançar:** toque no botão do item (Lanche, Combo, P/M/G). Cada toque soma um. O número azul mostra quantos já foram para aquela pessoa.
4. **Revisar e enviar:** confira tudo separado por pessoa. Em **Ajustar** você marca "Sem tomate", escreve uma observação ou passa o item para outra pessoa. Com 2 iguais e só um sem tomate, use **Separar 1**.
5. **Enviar para a cozinha:** o pedido entra no quadro em azul, com o número da mesa e os itens por pessoa. Depois dá para lançar mais rodadas na mesma mesa.
6. **Mesas:** mostra cada mesa aberta e a etapa de cada pedido. Quando a cozinha marca **Pronto**, o celular vibra e avisa. Leve à mesa e toque em **Servido ✓**.
7. **Ver conta:** total por pessoa. O que foi "Para a mesa" é dividido igualmente entre as pessoas. Depois do pagamento, toque em **Fechar conta**.

## Taxa de entrega (por km)
- **Regra:** até 3 km, R$ 5,00. Passando disso, mais R$ 2,00 por km, cobrando só o pedaço. Exemplo: 5,2 km = R$ 5 + 2,2 × R$ 2 = **R$ 9,40**. A distância é medida pela rua, da Sabor de Família até o cliente.
- **No site:** quando o cliente digita o CEP, a rua aparece sozinha. Com o número preenchido, o carrinho mostra a taxa, os km e o total. A mensagem do WhatsApp já vai com "Entrega (x km)" e o total certo. O endereço de entrega passou a ser obrigatório.
- O site mostra ao cliente o local que achou no mapa. Quando a palavra "aproximado" aparece, é porque o mapa achou a rua, mas não o número. Ruas muito compridas podem dar diferença; confira nesses casos.
- Se o mapa não achar o endereço, o pedido vai com "taxa a confirmar". Aí é só **Editar** o pedido no quadro e colocar a taxa.
- **No balcão:** em **+ Novo pedido > Entrega**, a taxa é calculada quando você digita o endereço. Dá para mudar o valor à mão.
- **No quadro:** cada entrega mostra a linha "🛵 Entrega (x km)". "Vendido hoje" mostra quanto disso foi de entregas.
- **Para o motoboy:** cada entrega mostra em destaque, num quadro preto, quanto ele recebe e quantos km são. No topo e no fim da tela aparecem os ganhos do dia.
- Para mudar os valores, os números ficam no começo do arquivo `lib/frete.js`; depois é preciso publicar de novo.
- **Limite de distância:** o site só aceita entregas até **7,2 km** pela rua, que é a distância da Sabor de Família até a Estação Guaianases. Mais longe que isso, o cliente vê "Fora da área de entrega" e só pode escolher Retirada. No balcão, o painel avisa, mas deixa você lançar. O limite se muda em **⚙️ Ajustes**.

## Imprimir a comanda
- Cada cartão do quadro tem o botão **🖨️**. Depois de impresso, ele fica **🖨️✓**.
- A comanda da cozinha sai em letras grandes e sem preços. Quando o pedido vem do garçom, os itens saem separados por pessoa.
- Em entrega e retirada, sai junto, depois da linha de corte ✂, uma **via com preços, endereço e troco**, para ir na sacola.
- Em **🖨️ Impressão** escolha o papel (bobina 80 mm, 58 mm ou folha comum) e quando imprimir sozinho: **só no botão**, **ao começar preparo** (recomendado) ou **assim que chegar**. Use **Imprimir teste** para conferir. Essa escolha vale só para o computador onde foi feita.
- **Sem a janela de impressão:** no computador da impressora, deixe a impressora térmica como padrão do Windows. Depois crie um atalho do Chrome e, em Propriedades > Destino, acrescente ao final: ` --kiosk-printing https://sabor-de-familia.pages.dev/painel`. Abrindo o painel por esse atalho, a comanda sai direto.

## Motoboy
- No painel, toque em **🛵 Motoboy** e mande o link pelo WhatsApp. O motoboy **não precisa da senha do painel**: o link só mostra pedidos de **Entrega** e só deixa marcar "saí" e "entregue".
- Ele vê, ao vivo (atualiza a cada 5 segundos), o pedido passar por **Na fila → Na chapa → Pronto → Em rota → Entregue**. Quando o quadro muda para **Pronto**, o celular dele toca e vibra até ele tocar em **Estou indo**.
- Cada entrega mostra o ganho dele (taxa e km), nome, telefone, endereço, quanto receber do cliente e quanto levar de troco. Tem botões para abrir a rota no **Google Maps**, no **Waze** ou, no iPhone, no **Mapas** da Apple. O app usado por último fica em primeiro.
- **Peguei, saindo para entrega** marca o pedido como em rota. No quadro aparece "🛵 Saiu às 19:40". Aí o botão **Avisar que saiu** abre o WhatsApp do cliente com a mensagem pronta. Com 2 ou mais entregas, aparece **Rota com as entregas**, uma rota só no Google Maps.
- **Entregue** finaliza o pedido no quadro. Embaixo da tela fica o resumo do turno: entregas feitas e o dinheiro recebido em espécie, para acertar no caixa.
- Ele deve deixar a tela aberta. Ela fica ligada sozinha na maioria dos celulares, e o botão no topo controla isso.
- O aviso de "saiu para entrega" já leva o link de acompanhamento do pedido. Depois de **Entregue**, a **⭐** abre o WhatsApp do cliente pedindo a avaliação no Google, se o link de avaliação estiver em Ajustes.
- Trocou de motoboy ou o link vazou? Em **🛵 Motoboy**, toque em **Trocar link**. O link antigo para de funcionar em até 2 minutos.

## Acompanhar o pedido (cliente)
- Toda mensagem de pedido do site termina com um link **"Acompanhe o pedido"**. Por ele, o cliente vê sozinho, ao vivo, a etapa: recebido → na chapa → pronto → saiu para entrega → entregue. No site também aparece o botão verde "🛵 Acompanhar pedido".
- Não sai mensagem automática no WhatsApp: isso exigiria a API paga do WhatsApp Business. O cliente acompanha pelo link.
- Pedido feito no balcão ou por telefone: o botão **🔗** do cartão abre o WhatsApp do cliente com o link pronto.

## Cliente de volta
- O cartão mostra **"⭐ Cliente de volta · 5º pedido"** ou **"Primeiro pedido"**. A conta é pelo telefone e usa os pedidos já guardados; não precisa de cadastro.
- Em **+ Novo pedido**, ao digitar o telefone aparece quantas vezes a pessoa já pediu e quanto gastou. O nome e o último endereço são preenchidos sozinhos.

## Avaliação no Google
- Em **⚙️ Ajustes**, cole o link de avaliação. Ele fica no Perfil da Empresa no Google: **Pedir avaliações › copiar link**.
- Com o link salvo, o cartão finalizado ganha o botão **⭐ Avaliação**, que abre o WhatsApp do cliente com o pedido de avaliação. A página de acompanhamento também mostra "Avaliar no Google" quando o pedido termina.

## Pix com QR Code
- No site, quem escolhe Pix vê o QR Code e o "Copia e Cola" **com o valor exato do pedido**. Os dois também aparecem na página de acompanhamento.
- **Hoje a chave é de EXEMPLO e não existe.** Por isso o site avisa o cliente para não pagar por ali. Para ligar de verdade, em **⚙️ Ajustes** coloque a chave Pix da loja, o nome do recebedor e a cidade, sem acentos. Confira a chave com cuidado.

## Zerar os pedidos de teste
- Em **⚙️ Ajustes**, no quadro vermelho, digite **ZERAR** e toque em **🗑️ Zerar pedidos**.
- Todos os pedidos são apagados: quadro, caixa, relatório e contagem de cliente de volta. O cardápio e os ajustes continuam.
- Uma cópia fica guardada por 30 dias. Se zerou sem querer, peça para recuperar.

## Caixa e relatório
- A aba **Caixa e relatório** conta só os pedidos **finalizados**.
- **Um dia** é o fechamento do caixa: total por forma de pagamento, número de pedidos, valor médio e o **acerto do motoboy**. O acerto compara o dinheiro que ele recebeu dos clientes com as taxas que ele ganhou e diz quem paga quem. O botão **🖨️ Imprimir** tira o fechamento na impressora da comanda.
- **7 dias**, **30 dias** e **Este mês** mostram o relatório: mais vendidos, horários de pico, dias da semana, bairros que mais pedem e de onde vieram os pedidos.

# Cardápio

## Adicionais pagos
- No **Editar** do item, em **Adicionais pagos**, coloque o nome e o preço (ex.: Bacon R$ 8,00). O cliente marca no site, o garçom marca em **Ajustar**, e o valor soma no item. Na comanda sai "+ Bacon".
- **Os preços que estão lá agora são sugestões. Confira e ajuste:**
  - Pratos: ovo frito 3, batata frita pequena 6.
  - Batatas: cheddar 5, bacon 6, catupiry 5.
  - Feijoada e bebidas: sem adicionais.

## Acabou um item hoje
Marque **Esgotado hoje** no item. Ele continua no site, mas ninguém consegue pedir.
No dia seguinte, desmarque.

## Tirar um item do cardápio
- Por um tempo: desmarque **No cardápio**. Ele some do site, mas fica guardado no painel.
- Para sempre: toque em **Editar** e depois em **Excluir item**.

## Mudar preço, nome ou descrição
1. Toque em **Editar** no item.
2. Mude o que precisar. Preço pode ser escrito como `84,90`.
3. Toque em **Salvar**.

Deixe o preço vazio para aparecer "Preço no WhatsApp".

## Prato novo
1. Escolha a categoria no alto (Lanches e salgados, Marmitex…).
2. Toque em **+ Novo item**.
3. Preencha:
   - **Foto**: toque em **Escolher foto**. Pode ser do celular. Prefira foto deitada, com o prato no centro.
   - **Nome** e **Descrição** (o que vem no prato).
   - **Opções e preços**: uma linha por opção, por exemplo "Lanche" e "Combo", ou "Pequena", "Média" e "Grande". Se for um preço só, deixe o nome da opção vazio.
   - **Ingredientes que o cliente pode tirar**: digite, por exemplo, `cebola` e toque em **Adicionar**. No site aparece "Sem cebola".
4. Toque em **Salvar**.

## Mudar a ordem
Use as setas ↑ e ↓ ao lado de cada item.

## Categorias
**Editar categoria** muda o nome, o texto de cima e o aviso de baixo (por exemplo, o que vem no combo). Ali também dá para criar uma categoria nova.

Tudo o que é salvo aparece no site na hora. Se aparecer "Não salvou", confira a internet e tente de novo.

---

## Para quem cuida do site (técnico)
- Hospedagem: Cloudflare Pages, projeto `sabor-de-familia`, na conta do Isaque. O cardápio e as fotos ficam no KV `sabor-de-familia-dados`.
- Publicar mudanças no código: na pasta do projeto, rode `npm run deploy`.
- Trocar a senha do painel: `npx wrangler pages secret put SENHA --project-name sabor-de-familia` e depois `npm run deploy`.
- Se o KV estiver vazio, o site usa `site/cardapio.json`.
