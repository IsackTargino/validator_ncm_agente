# Validator NCM Agente

Aplicação com backend em Python e frontend em Next.js para validação de NCM.

## Estrutura

- **Raiz**: scripts Python (`api_main.py`, `api_http.py`, `main.py`, etc.)
- **web/**: aplicação Next.js (frontend)

## Como rodar localmente

### Backend (Python)
```bash
python -m venv .venv
.venv\Scripts\activate   # Windows
pip install -r requirements.txt
# O frontend Next.js chama o Python por spawn; não precisa subir a API HTTP em dev.
```

### Frontend (Next.js)
```bash
cd web
npm install
npm run dev
```

Em desenvolvimento, o Next.js usa **spawn** para rodar o Python na sua máquina (tenta `python`, `py`, `python3`). Não defina `API_URL`. Se o Python não for encontrado no Windows, crie em `web/.env` a variável `PYTHON_BIN=py` (ou o caminho completo do executável).

---

## Deploy (evitar "spawn python ENOENT")

Em ambientes como **Vercel** não há Python; o erro `spawn python ENOENT` aparece. Solução:

1. **Subir a API Python** em um serviço com suporte a Python (Railway, Render, Fly.io, etc.):
   - Use o arquivo `api_http.py` (FastAPI).
   - Comando de start: `uvicorn api_http:app --host 0.0.0.0 --port $PORT`
   - Instale dependências: `pip install -r requirements.txt`
   - Envie a raiz do projeto (onde estão `api_http.py`, `main.py`, CSVs, etc.).

2. **No app Next.js (ex.: Vercel)** defina a variável de ambiente:
   - **`API_URL`** = URL pública da API Python (ex.: `https://seu-app.railway.app`), **sem** barra no final.

Assim o frontend em produção passa a chamar a API por HTTP em vez de spawn, e o erro some.

## Repositório

Projeto no GitHub: [validator_ncm_agente](https://github.com/IsackTargino/validator_ncm_agente)

Clone com:
```bash
git clone https://github.com/IsackTargino/validator_ncm_agente.git
```
