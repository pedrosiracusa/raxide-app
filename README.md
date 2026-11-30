# Raxide

Web app simples para dividir custos de churrasco, pizza e encontros entre amigos, hospedado em **Cloudflare Workers + Static Assets + D1 (SQLite)** no domínio `raxide.casa199.com.br`.

## Desenvolvimento local

1. Instale as dependências:
   ```bash
   npm install
   ```
2. Aplique a migration inicial no banco D1 local:
   ```bash
   npm run db:migrate:local
   ```
3. Crie um arquivo `.dev.vars` na raiz com as variáveis locais:
   ```ini
   GOOGLE_CLIENT_ID="seu-client-id.apps.googleusercontent.com"
   ADMIN_EMAIL="seu-email@gmail.com"
   SESSION_SECRET="uma-chave-aleatoria-longa-para-dev"
   ```
4. Rode os testes e a verificação de tipos:
   ```bash
   npm run typecheck
   npm test
   ```
5. Inicie o frontend e o Worker em paralelo:
   ```bash
   npm run build
   npm run dev:worker
   ```
   *(Ou `npm run dev:client` + `npm run dev:worker` para hot-reload no Vite).*

## Deploy na Cloudflare (`raxide.casa199.com.br`)

1. Crie o banco D1 na sua conta Cloudflare:
   ```bash
   npx wrangler d1 create raxide-db
   ```
   Copie o `database_id` gerado para o campo `d1_databases[0].database_id` em `wrangler.jsonc`.
2. Aplique a migration em produção:
   ```bash
   npm run db:migrate:remote
   ```
3. Configure `GOOGLE_CLIENT_ID` e `ADMIN_EMAIL` em `wrangler.jsonc` (ou via Dashboard) e cadastre o segredo da sessão:
   ```bash
   npx wrangler secret put SESSION_SECRET
   ```
4. No Google Cloud Console, adicione `https://raxide.casa199.com.br` (e `http://localhost:5173` / `http://127.0.0.1:8787` para dev) em **Authorized JavaScript origins** do seu OAuth Client ID.
5. Faça o build e deploy:
   ```bash
   npm run deploy
   ```
6. No painel do Worker na Cloudflare, adicione o Custom Domain **`raxide.casa199.com.br`**.
