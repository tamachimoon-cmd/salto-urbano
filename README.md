# Salto Urbano

Jogo de parkour nos telhados, com três personagens jogáveis:

- **Corredor** — personagem original
- **Luna** — mensageira dos telhados (Impulso Aéreo)
- **Artemis** — guardião dos telhados (Rolamento Fantasma)

Há obstáculo no percurso (caixas, antenas e drones), ranking e corridas ao vivo.

## Jogar

Produção: https://salto-urbano.vercel.app

## Como está organizado

- `index.html` — jogo completo (front-end)
- `capa.jpg` — capa 16:9 usada no menu
- `og.jpg` — imagem de prévia (Open Graph / WhatsApp)
- `api/game.js` — API de ranking e corridas (Upstash Redis via REST, sem pacotes npm)

As variáveis de ambiente do Redis (`KV_REST_API_URL`, `KV_REST_API_TOKEN` e equivalentes) ficam só no painel do Vercel. Não commite `.env` nem segredos.

## Como publicar

O repositório é público em [tamachimoon-cmd/salto-urbano](https://github.com/tamachimoon-cmd/salto-urbano) e está ligado ao projeto **salto-urbano** no Vercel (time `tamachimoon-2797`).

1. Faça o push na branch `main`.
2. O Vercel gera um deploy de produção em https://salto-urbano.vercel.app.

Deploy manual, se precisar:

```bash
vercel --prod --scope tamachimoon-2797 --yes
```
