# Estratégia de arte — Deepworks

> Levantamento feito em 2026-11-28. Preços de promoção podem mudar.

## 1. O que foi testado

| Tentativa | Resultado |
|---|---|
| Geração de imagem (moodboard + tileset) | **Falhou**: `Invalid credential` — não há provider de imagem configurado no ambiente |
| itch.io `tag-isometric` (2.609 resultados) | 95% isométrico 2:1 ou top-down. Usar obrigaria a mudar a perspectiva travada no GDD |
| itch.io `tag-mining` (204 resultados) | Melhor prateleira, mas ainda dominada por top-down |
| Autoria de SVG (eu escrevendo o vetor) | **Funcionou** — ver `assets/art/` |

## 2. O problema central

**Não existe pack pronto de mina em corte lateral (side-view cutaway) no itch.io.** É um nicho de arte:
Hammerting, Beneath the Mountain, SteamWorld Dig — todos com arte própria, não comprada.

Isso é uma escolha, não um obstáculo:

- **Perspectiva lateral** = identidade do jogo (é o "descer na mina"), mas arte é 100% custom.
- **Top-down** = abre um mercado gigante de packs baratos, mas mata a leitura de profundidade/estratos e transforma "descer" em "mudar de andar".

Recomendação: **manter lateral e assumir arte custom.** O custo não é tão alto quanto parece neste estilo flat (poucas cores, silhuetas fortes): é um kit de ~80–120 sprites, não milhares.

## 3. Shortlist (com licença verificada)

| Pack | Preço | Licença | Perspectiva | Veredito |
|---|---|---|---|---|
| [Tiny Town RPG MiningTiles](https://pixelhouse.itch.io/tiny-town-rpg-miningtiles) | US$ 1,50 | Comercial OK; **não redistribuir**; proibido treinar IA; crédito opcional | Top-down RPG 16px | **Melhor compra de referência**: 5 minérios + ícones + lingotes + iluminação/decor. Estrutura de tileset para estudar, não para usar direto |
| [STRANDED — Factory Pack](https://penusbmic.itch.io/stranded-factory-pack) | US$ 2,39 | Comercial OK; não revender individualmente; crédito pedido | 3/4 top-down | **Ótimo para automação** (esteira, forja, gerador, quarry, 6 minérios). Sprites frontais funcionam em diorama. Candidato real |
| [Caves and Mines Tiles](https://finalbossblues.itch.io/caves-and-mines-tileset-time-elements) | US$ 6 | Comercial | RPG top-down SNES | Só referência de paleta |
| [16Bit Miner Animated Character](https://dkproductions.itch.io/16bit-miner-animated-character) | não verificado | não verificado | side-view | Candidato para o protagonista — **verificar licença antes** |
| [Free Mining Pixel Icons](https://free-game-assets.itch.io/free-mining-pixel-3232-icons) | grátis | verificar | ícones | Bom para UI de mochila/mercado |
| [Pixel Rock Pile Pack](https://karsiori.itch.io/pixel-art-rock-pile-pack) | grátis | verificar | props | Detalhe de cenário |
| Kenney (kenney.nl) — *Pixel Platformer Industrial*, *1-Bit Pack* | **CC0** | Domínio público, sem atribuição | side-view | **Base segura para greybox**, zero risco jurídico |

## 4. Decisão por etapa

**Protótipo (agora):** arte procedural em código. Custo 0, licença 0, e o protótipo é descartável mesmo.
Nada de comprar pack antes de saber se o loop é divertido.

**MVP em Godot:** kit próprio em SVG (autoral, consistente, editável, exporta para PNG em qualquer resolução)
+ Kenney CC0 para props industriais. Se o escopo crescer, contratar um artista para o kit de tiles.

**Jogo comercial:** kit custom é obrigatório de qualquer forma (o pack do concorrente nunca vai ter
o seu minério, o seu carrinho, a sua camada de granito). Orçar ~US$ 300–800 para um kit flat de 32px
com 3 camadas de rocha, 5 minérios, personagem, trilho, carrinho e props — ou fazer em SVG.

## 5. Armadilhas de licença (anotar)

1. **"Free" ≠ "CC0".** Muitos packs "free" são grátis para baixar e proíbem uso comercial.
2. **Proibição de redistribuir** é padrão em pack pago — significa que você não pode subir os arquivos no seu repositório público. Manter `assets/` fora do git ou em repo privado.
3. **"Sem treinar IA"** já aparece em pack pago (Tiny Town). Se um dia usarmos geração de imagem como referência de estilo, checar.
4. **Atribuição**: quase todos pedem crédito. Montar `CREDITS.md` desde o primeiro asset usado.
5. **Bundle muda a licença?** Não — a licença do bundle é a do pack individual.

## 6. O que eu já produzi

- `assets/art/sample-tiles.svg` — 8 tiles 64px: terra, pedra, granito, bedrock + carvão, cobre, prata, ouro.
- `assets/art/miner.svg` — minerador 96×128, flat, com capacete/lanterna/picareta.

São **prova de direção de arte**, não assets finais. Servem para responder: essa paleta e esse nível
de detalhe funcionam na tela pequena? Se sim, eu escrevo o kit completo em SVG nesta mesma linguagem.
