# Deepworks — protótipo em primeira pessoa (v0.6)

Voxel 3D com Three.js. **Não é o jogo final** — serve para testar a sensação de cavar em primeira pessoa.

```
npm install
npm run dev      # http://localhost:5173
npm run build    # typecheck + build
```

`?seed=123` na URL gera outro mundo.

## Stack

| Camada | Tecnologia |
|---|---|
| Render | **Three.js** (WebGL): mundo em voxels, um `InstancedMesh` por tipo de bloco |
| Mundo | `Int8Array` 48×28×48, cavernas por caminhada aleatória, minério nas paredes expostas |
| Colisão | AABB contra voxels, eixo por eixo, com passo automático de 1 bloco |
| Mineração | raycast DDA do centro da tela, até 5,5 blocos |
| HUD / mercado / oficina | DOM + CSS |
| Som | WebAudio sintetizado |

## Controles

| Ação | Tecla |
|---|---|
| Andar | `WASD` |
| Olhar | mouse (clique na tela para travar) |
| Pular | `espaço` |
| Minerar | **clique e segure** na rocha |
| Interagir | `E` perto de depósito / mercado / bancada |
| Escada (mina) | `L` — coloca na parede mirada; `espaço` sobe, `S` desce |
| Pilar (mina) | `G` — escora o teto (segura o desabamento num raio de 7 blocos) |
| Tocha (mina) | `T` — ilumina o ponto onde for colocada |
| Lanterna | `F` |
| Portal de volta | segure `Q` |
| Painéis | `M` mercado · `B` oficina |

## O que existe

- **Vila na superfície**: campo com grama, três prédios (depósito, mercado, oficina), postes de latão, e o **morro** com a entrada da mina
- **Mundo em voxels** com cavernas conectadas, poço de entrada e minério por profundidade (carvão e cobre em cima; latão e éter embaixo)
- **Mineração**: realce do bloco mirado, rachadura por tempo, quebra, coleta direta na mochila
- **HUD**: dinheiro, depósito, profundidade, camada, mochila por minério
- **Mercado** com preço dinâmico e **oficina** (picareta e mochila) — os mesmos sistemas da versão isométrica
- Iluminação: sol, luz ambiente e **lanterna do capacete** (ponto de luz na câmera)

## O que não está

- Salvar/carregar
- Água e lava
- Sprint/agachar, som de passos
- Céu com nuvens ou ciclo de dia

## Verificação

`node scripts/fp.mjs` — abre o jogo, acha um veio, mira nele, segura o clique e confere que o
minério entrou na mochila. Requer WebGL (roda com SwiftShader no headless, devagar: ~5 fps).

A versão isométrica anterior está preservada em `src/legacy/` (fora do build).

## Publicar no GitHub Pages

O build usa `base: './'` (vite.config.ts), ent?o funciona tanto em
`usuario.github.io` quanto em `usuario.github.io/repositorio/` sem mudar nada.

1. Crie o reposit?rio no GitHub e suba o c?digo na branch `main`:

   ```
   git init
   git add .
   git commit -m "primeiro commit"
   git branch -M main
   git remote add origin https://github.com/USUARIO/REPO.git
   git push -u origin main
   ```

2. No reposit?rio: **Settings ? Pages ? Build and deployment ? Source = GitHub Actions**.
   O workflow em `.github/workflows/deploy.yml` j? est? pronto e roda a cada push na `main`.

3. Em ~1 minuto o jogo fica em `https://USUARIO.github.io/REPO/`.

Alternativa manual (sem Actions): `npm run build` e publicar a pasta `dist/`
numa branch `gh-pages`.

O `dist/` e o `node_modules/` est?o no `.gitignore` ? o build acontece no CI.
