# Deepworks — Diretrizes de Design (v0.1, MVP)

> Status: rascunho para discussão. Nada aqui é final.
> Escopo deste documento: **apenas o MVP jogável**. Tudo que vem depois está na seção 12.

---

## Revisão v0.2 — o jogo virou isométrico (2026-11-28)

Depois de jogar o protótipo lateral, a direção mudou. O que vale agora:

| Antes (v0.1) | Agora (v0.2) |
|---|---|
| Corte lateral, um mundo vertical contínuo | **Isométrico top-down, um mapa por andar** |
| "Descer" = cavar para baixo no mesmo mapa | "Descer" = abrir um poço e trocar de andar |
| 120×60 tiles com 3 camadas | 40×40 por andar, 5 andares |
| Movimento por célula na horizontal/vertical | Movimento por célula nos 4 eixos do grid (na tela, diagonais) |
| Depósito na superfície do mesmo mapa | Depósito no acampamento do andar 0 |

O que **não** mudou: o loop (minerar → carregar → depositar → vender → investir), o mercado raso,
o salário por minuto, a venda manual, e a regra de que trabalhador não abre túnel.

Consequência de design a observar no playtest: o eixo "profundidade" deixou de ser visível na tela.
O jogador sente que desceu pelo HUD, pela paleta da camada e pelo minério novo — não pela geometria.
Se isso se mostrar fraco, a correção é uma **vista de corte da mina** como tela separada (um "mapa
da operação" mostrando os andares empilhados), não voltar ao lateral.

---

---

## 0. A tese do jogo em uma frase

**A mina é o motor; o mercado é o adversário.**

O jogador não é desafiado por inimigos, mas por duas forças que puxam em direções opostas:

1. **A mina pede investimento** (picareta, trilho, trabalhador) para render mais.
2. **O mercado pune quem vende tudo de uma vez** — e o salário dos trabalhadores cobra todo minuto.

Isso é a identidade. Não é "minerar e vender"; é **decidir o ritmo**: quanto expandir, quanto estocar, quando liquidar. Todos os sistemas abaixo existem para servir a essa tensão.

**Pilares**

| Pilar | O que garante |
|---|---|
| Cavar é gostoso | Feedback forte por bloco: partículas, som, número subindo |
| Profundidade é progresso | Descer = minério melhor + rocha mais dura = upgrade obrigatório |
| Automação é alívio | Cada contratação/trilho remove trabalho manual *visível* |
| O mercado é um quebra-cabeça | Vender bem vale mais que minerar muito |
| Diorama vivo | Você olha a mina e entende a operação sem ler número |

**Anti-pilar:** não é um jogo de ação nem de sobrevivência. Sem combate, sem vida, sem fome. O risco é econômico, não físico.

---

## 1. Loop principal

```
        ┌─────────────────────────────────────────────┐
        │                                             │
   CAVAR ──► CARREGAR ──► VOLTAR ──► DEPOSITAR ──► VENDER
   (manual)  (mochila     (subir ou   (estoque)     (mercado:
              cheia =      usar          │           preço cai
              tensão)      trilho)       │           ao vender)
                                          ▼              │
        ┌──────────────────────────────────────────────┘
        │
   INVESTIR ──► (picareta / trilho / carrinho / trabalhador)
        │
        ▼
   DESCER MAIS ──► rocha mais dura ──► minério mais caro
```

Ciclo curto (30–60 s): cavar → mochila cheia → voltar → depositar.
Ciclo médio (3–6 min): vender no pico → comprar algo → descer um nível de rocha.
Ciclo longo (sessão MVP, ~25 min): chegar na camada profunda com a operação rodando sozinha.

**Regra de ouro do MVP:** se o jogador não sente vontade de olhar o gráfico do mercado antes de vender, o mercado está fraco demais.

---

## 2. Mundo e movimento (decisão estrutural)

**DECIDIDO: mundo em grade de tiles, personagem com movimento suave entre células.**

- Mina de **120 tiles de largura × 60 de profundidade** na v1. Tile lógico = 32 px.
- O personagem ocupa 1 tile. Andar = entrar na célula vizinha (interpolado, ~0,15 s por célula). Cavar = pressionar direção contra um bloco sólido.
- **Sem gravidade simulada.** Descer = cavar para baixo ou entrar em túnel aberto.
- O mundo tem 1 camada jogável + parede de fundo decorativa (é o que dá a leitura de "corte" 2.5D).

**Por que assim**
- Zero bugs de física/colisão — o que mais consome tempo em protótipo de plataforma.
- A* único serve para o jogador *e* para todos os trabalhadores. IA de minerador fica trivial: "ache o minério mais próximo, vá até ele, cave, repita".
- Túneis ficam legíveis, o que importa quando a tela tem 15 personagens e trilhos.

**Custo aceito:** perde o "pulo e escalada" do SteamWorld Dig. Em troca, ganha-se um jogo de gestão que funciona.

> Alternativa descartada (reversível): plataforma com gravidade. Mais gostoso de controlar, porém triplica o custo da IA de trabalhadores e do design de nível. Se o teste do MVP mostrar que cavar está sem graça, reconsideramos.

**Layout da mina**
- Superfície (topo, ~6 tiles): escritório, depósito, mercado/balcão, área de construção.
- Abaixo: rocha. O jogador cava a entrada onde quiser.
- Poço/elevador inicial: um túnel vertical de 3 tiles de largura já aberto até 5 de profundidade, só para o jogador entender que "descer" é o eixo do jogo.

---

## 3. Mineração

**Um tile tem:** tipo de rocha (dureza) + opcionalmente um minério.

| Rocha | Dureza (golpes) | Onde |
|---|---|---|
| Terra | 1 | 0–8 |
| Pedra | 3 | 8–24 |
| Granito | 7 | 25–44 |
| Basalto | 14 | 45+ (pós-MVP) |

- Tempo de cavar = `dureza / poder_da_picareta`, mínimo de 0,12 s. Picareta tier 1 tem poder 1, tier 2 poder 3, tier 3 poder 7.
- **Granito exige picareta tier 2** (com tier 1 o tempo fica proibitivo: ~7 s por bloco). É o portão de progressão — não é uma parede mágica, é atrito econômico.
- Minério dropa **1–3 unidades** com variância (dá o "pop" satisfatório e faz cada veio valer a pena).
- **Veios, não ruído uniforme:** cada minério é gerado em clusters (random walk de 8–40 tiles). O jogador aprende a "ler" a pedra: achar um veio de ouro é um evento.
- Tiles de minério têm um **glint** (brilho pulsante sutil) visível no escuro. Minérios profundos brilham mais.
- Feedback obrigatório: tremor de 2 px, partículas na cor do minério, som por tipo de rocha, número flutuante `+2`.

**Decisão de escopo:** nada de desmoronamento, água, gás ou lava no MVP. Perigo no MVP é só econômico (ficar sem dinheiro).

---

## 4. Profundidade e progressão

MVP tem **3 camadas** (o GDD original previa 5 — cortadas para depois).

| Camada | Prof. | Rocha | Minérios | Papel |
|---|---|---|---|---|
| 0 — Solo | 0–8 | Terra | Carvão, Cobre | Tutorial, caixa inicial |
| 1 — Rocha | 9–24 | Pedra | Cobre, Ferro | Primeiro upgrade de picareta |
| 2 — Profundo | 25–44 | Granito | Prata, Ouro | Recompensa, exige tier 2 |

- Fundo da v1: 45. Abaixo disso, "rocha impenetrável" (escuridão) — o jogador vê que existe mais.
- Cada camada muda **cor da rocha, cor da luz ambiente e trilha sonora**. Descer tem que *parecer* descer.
- Nenhuma camada é bloqueada por portão de história: é sempre a picareta e o dinheiro.

---

## 5. Mochila, depósito e venda

**Três lugares distintos — e isso é design, não burocracia:**

| Lugar | Função | Por que separado |
|---|---|---|
| Mochila (30 un.) | Limite do que você carrega | Cria o ciclo "voltar" e dá valor ao trilho |
| Depósito (ilimitado na v1) | Estoque da empresa | Permite **segurar** minério esperando preço |
| Mercado | Converte estoque em dinheiro | É onde o jogo acontece |

- Depositar **não vende**. Vender é um ato consciente no balcão do mercado.
- Capacidade em **unidades** (não em peso): mais legível, mais fácil de balancear. Carvão e ouro ocupam o mesmo espaço — o que já é uma decisão: ouro é melhor por mochila, então profundidade se paga sozinha.
- Upgrade de mochila (30 → 50 → 80) entra como item de loja barato no MVP.

> Alternativa: auto-venda ao depositar. Mais simples, mas mata o pilar do mercado. Não recomendo.

---

## 6. Mercado dinâmico (o coração)

### Modelo

Cada minério tem: `preçoBase`, `índice` (começa em 1,00), `volatilidade`, `profundidadeDeMercado`.

A cada **10 s**:
```
índice += 0,02 × (1 − índice)              // reversão à média
índice += ruído_gaussiano × volatilidade   // mercado vivo
índice  = clamp(índice, 0,35 ; 2,50)
```
`preçoExibido = preçoBase × índice × multiplicadorDeEvento`

### O que diferencia o jogo: mercado raso

Vender `X` unidades de uma vez **empurra o preço para baixo**, e o preço volta devagar:

```
impacto   = X / profundidadeDeMercado
índice   -= impacto
recuperação: +2% do desvio por tick
```

| Minério | Preço base | Profundidade | Leitura |
|---|---|---|---|
| Carvão | $10 | 250 | Pode despejar, é commodity |
| Cobre | $22 | 150 | Aguenta volume |
| Ferro | $40 | 90 | Cuidado ao vender em lote |
| Prata | $85 | 40 | Vender 40 já derruba ~50% |
| Ouro | $180 | 15 | Vender 15 de ouro trava o preço por minutos |

**Consequência de design desejada:** achar ouro não é "ganhei dinheiro", é "tenho um problema de liquidez". O jogador passa a vender ouro em gotas, ou a esperar evento de demanda, ou a usar ouro para comprar equipamento em vez de moeda. É aqui que o jogo fica interessante.

### Eventos (MVP: 3 tipos)

A cada 3–5 min, 40% de chance de um evento com duração de 90–150 s. Banner no topo + destaque no mercado.

- **Obra pública** — demanda de um minério +70% (ex.: "Ferrovia em Aurora: ferro em alta").
- **Descoberta** — um minério cai -40% ("Novo veio em Bruma: prata em baixa").
- **Contrato** — cliente quer 40 un. de cobre em 3 min por 1,8× o preço. (versão MVP do sistema de contratos)

### UI de mercado
Card por minério: preço atual, variação %, **sparkline dos últimos 5 min**, estoque, botões `Vender 1 / 10 / Tudo`, e o aviso "vender tudo derruba o preço em X%". Sem esse aviso, a mecânica é invisível e o jogador se sente roubado.

---

## 7. Trabalhadores

**Só um tipo no MVP: Minerador.** (Transportador, engenheiro, geólogo, supervisor → pós-MVP.)

- Custo de contratação: **$150**. Salário: **$6/min**, debitado automaticamente. Aviso vermelho no HUD quando o caixa cobre menos de 2 min de folha.
- Se o caixa não cobre a folha: o trabalhador **para de trabalhar** (não demite, não gera dívida). Ele fica ocioso com um "!" — o jogador sente o custo imediatamente, sem punição irreversível.
- Comportamento:
  1. Recebe uma **zona de trabalho** (retângulo pintado pelo jogador com o mouse).
  2. Acha o tile de minério mais próximo dentro da zona.
  3. Cava (mesma regra de dureza, com multiplicador de eficiência ~0,8× do jogador).
  4. Quando enche (15 un., metade da mochila do jogador), leva ao **ponto de entrega mais próximo**: depósito da superfície *ou* estação de trilho.
  5. Repete.
- Sem zona definida → ocioso (não vagueia; nada pior que IA imprevisível).
- Trabalhador não cava rocha sem minério: ele **não abre túneis**, só extrai. Abrir caminho é trabalho do jogador — mantém o jogador dono do espaço.

**Por que o salário por minuto importa:** cria pressão de tempo contínua. Você não pode simplesmente "deixar rodando" — precisa vender. É o que amarra o mercado ao resto.

---

## 8. Trilhos e carrinhos

O objetivo do sistema é **encurtar a caminhada**, não substituir a mineração.

- **Trilho:** construído tile a tile, arrastando o mouse. Custo **$8/un.** Só pode ser colocado em tile **já escavado** (não-sólido). Construir trilho = decidir onde abrir túnel.
- **Estação:** $30, ocupa 1 tile, aceita entrega de trabalhador e do jogador.
- **Carrinho:** $60, capacidade **20 un.**, velocidade 4 tiles/s, vai e volta entre duas estações automaticamente. Carrega/descarrega instantaneamente.
- Sem trilho, o minerador caminha até a superfície. Com trilho, ele anda 5 tiles até uma estação. O ganho tem que ser **visível e imediato** (o número de viagens por minuto dobra ou triplica).
- Trilho tem curva e rampa (mesmo tile, sem física): qualquer sequência conectada de tiles conta. Sem sinalização, sem colisão entre carrinhos no MVP.
- Custo de manutenção de trilho: **zero** no MVP. Já temos salário como pressão; dois drenos é ruído.

**Regra de leitura:** trilho e carrinho precisam ser legíveis de longe — o jogador deve bater o olho e ver "meu minério está fluindo".

---

## 9. O jogador (o híbrido na prática)

Você começa cavando com as próprias mãos e **termina administrando**. A transição não é uma tela de "modo gestão": é o mesmo personagem, cada vez com menos motivo para cavar.

| Etapa | Minutos | O que você faz | Como o jogo muda |
|---|---|---|---|
| 1. Minerador solo | 0–5 | cava, carrega, vende | controle direto total |
| 2. Pequena operação | 5–12 | + trabalhador, zona, trilho | você cava só onde precisa abrir caminho |
| 3. Operação industrial | 12–20 | + 2º trabalhador, picareta tier 2, carrinho | você escolhe *onde* expandir, não cava mais |
| 4. Profundo | 20–30 | prata/ouro, decisões de venda | você joga o mercado |

**Meta do MVP:** chegar na camada 2 (prof. 25+) com 2 trabalhadores e uma linha de trilho funcionando, em ~25 min.

**Controles**
- `WASD` / setas: mover. Pressionar contra bloco sólido = cavar.
- `E`: interagir (depósito, mercado, balcão).
- `1..3`: atalhos de painel (Mercado / Loja / Trabalhadores).
- Mouse: UI, pintar zona de trabalho, construir trilho.
- `Esc`: pausa/salvar.

---

## 10. Apresentação 2.5D

Sem isométrico: isométrico destrói a leitura de "lado" que a navegação em grade precisa.

- **Corte lateral de diorama:** blocos desenhados com face frontal + aresta superior iluminada + sombra interna; parede de fundo com textura mais escura e deslocamento de **parallax 0,92×**.
- **Profundidade falsa:** primeiro plano (silhuetas de pedra, vigas) com parallax 1,06× e leve escurecimento; partículas passando.
- **Iluminação:** escuridão por camada (quanto mais fundo, mais escuro). Luz radial no jogador e nos pontos de luz colocados ($15). Isso é o maior ganho de atmosfera por linha de código no projeto inteiro.
- **Estilo:** flat com poucas cores por camada (terra = ocre, pedra = azul-acinzentado, granito = roxo-escuro), silhuetas fortes. Nada realista.
- **Paleta de minério:** carvão preto-fosco, cobre laranja, ferro azul-aço, prata branca, ouro amarelo quente. **A cor do minério é a única saturação forte na tela.**
- Escala: personagem 32 px, ~10 tiles de largura de tela visível em zoom 1,6×.

---

## 11. Escopo do MVP

### Dentro

- 1 região, 1 mina, 120×60 tiles
- 3 camadas, 5 minérios (carvão, cobre, ferro, prata, ouro)
- Personagem com movimento em grade + mineração manual
- Mochila, depósito, mercado com índice dinâmico, profundidade de mercado e 3 eventos
- Loja: 3 picaretas, 2 mochilas, trilho, estação, carrinho, ponto de luz
- 1 tipo de trabalhador com zona de trabalho
- Trilho + carrinho entre 2 estações
- Salvar/carregar local
- HUD + 3 painéis

### Fora (explicitamente)

Energia, ventilação, manutenção/desgaste, pesquisa/tecnologia, contratos complexos, múltiplas minas, múltiplas regiões, progressão de trabalhador, desmoronamento, água/lava, combate, dia/noite, multiplayer, áudio final (só placeholders).

### Critérios de sucesso (playtest)

1. Nos primeiros 30 s, alguém cava por vontade própria sem explicação.
2. O jogador volta à superfície por mochila cheia **antes** de se irritar com o limite.
3. A primeira automação gera um "ah, agora sim" audível.
4. O jogador hesita antes de clicar em "Vender tudo".
5. Uma pessoa joga 20+ min sem tutela.
6. Alguém diz "devia ter esperado o preço subir".

Se 1, 3 e 4 falharem, o jogo não tem identidade — é só um clone de minerador.

---

## 12. Depois do MVP (não construir agora)

Ordem de prioridade, por impacto sobre a tese:

1. **Segundo tipo de trabalhador (transportador)** e gargalos logísticos reais.
2. **Contratos** como sistema completo (prazo, penalidade, reputação).
3. **Pesquisa** (árvore curta: picareta, mochila, carrinho, automação).
4. **Energia** (máquinas de perfuração que substituem trabalhadores, mas exigem rede).
5. **Segunda mina / região** com mercado próprio e logística compartilhada.
6. **Manutenção e ventilação** (profundidade profunda como problema de infraestrutura).
7. Camadas 3–5 e minérios raros.

---

## 13. Decisões congeladas (2026-11-28)

Estas decisões estão fechadas para o MVP. Só reabrimos se o playtest contradizer.

| # | Decisão | Alternativa descartada |
|---|---|---|
| 1 | **Grade suave** (movimento célula a célula, sem gravidade) | Plataforma com gravidade |
| 2 | **Salário por minuto** ($6/min por trabalhador) — dreno contínuo e pressão de venda | Pagamento único na contratação |
| 3 | **Venda manual** no balcão do mercado | Auto-venda ao depositar |
| 4 | **3 camadas / 5 minérios** (carvão, cobre, ferro, prata, ouro) | 2 camadas / 3 minérios |

**Próximo passo:** ~~definir a stack e montar o esqueleto jogável~~ **feito:** protótipo web com
mundo em grade, veios, cavar, mochila e depósito (ver `README.md`). A fatia está validada por teste
automatizado. Próximo sistema a construir: **mercado dinâmico** — é o que decide se o jogo tem identidade.

Nota de design descoberta ao implementar: sem gravidade, o jogador sobe e desce livremente em
qualquer túnel aberto. O custo de voltar à superfície é só tempo, e um poço vertical cavado uma vez
vira elevador permanente. Isso é bom (recompensa escavar infraestrutura) — mas o céu acima da
superfície precisa ser bloqueado, senão o jogador flutua. Já implementado.

