# Validator NCM Agente

Aplicação para validação de NCM: frontend Next.js e lógica de avaliação em **TypeScript** (roda no Vercel sem Python).

## Estrutura

- **Raiz**: scripts Python opcionais (`api_main.py`, `api_http.py`, `main.py`) para uso local ou API externa.
- **web/**: aplicação Next.js com a **lógica em TS** (enriquecimento, NCM, NESH) — funciona no Vercel sem Python.

## Como rodar

```bash
cd web
npm install
cp ../.env .env   # opcional: OPENAI_API_KEY
npm run dev
```

Configure **`OPENAI_API_KEY`** em `web/.env` (ou nas variáveis de ambiente do Vercel). Os dados (tabela NCM e NESH) estão em `web/public/data/`.

## Deploy no Vercel (sem Python)

O app **já roda 100% no Vercel**: a lógica foi portada para TypeScript. Basta:

1. Conectar o repositório ao Vercel (pasta **web** como raiz do projeto, ou raiz com "Root Directory" = `web`).
2. Definir a variável de ambiente **`OPENAI_API_KEY`** no painel do Vercel.
3. Fazer o deploy.

Não é necessário `API_URL` nem subir a API Python em outro serviço.

### Opcional: usar a API Python

Se quiser usar o backend Python (Railway, Render, etc.), defina **`API_URL`** com a URL da API; o front passará a chamar essa API em vez da lógica em TS.

## Repositório

Projeto no GitHub: [validator_ncm_agente](https://github.com/IsackTargino/validator_ncm_agente)

Clone com:
```bash
git clone https://github.com/IsackTargino/validator_ncm_agente.git
```
