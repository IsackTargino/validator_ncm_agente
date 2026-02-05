# Projeto 1

Aplicação com backend em Python (FastAPI) e frontend em Next.js.

## Estrutura

- **Raiz**: scripts Python e API (`api_main.py`, `main.py`, etc.)
- **web/**: aplicação Next.js (frontend)

## Como rodar

### Backend (Python)
```bash
# Criar ambiente virtual e instalar dependências
python -m venv .venv
.venv\Scripts\activate   # Windows
pip install -r requirements.txt   # se existir
uvicorn api_main:app --reload
```

### Frontend (Next.js)
```bash
cd web
npm install
npm run dev
```

## Repositório

Projeto no GitHub: [validator_ncm_agente](https://github.com/IsackTargino/validator_ncm_agente)

Clone com:
```bash
git clone https://github.com/IsackTargino/validator_ncm_agente.git
```
