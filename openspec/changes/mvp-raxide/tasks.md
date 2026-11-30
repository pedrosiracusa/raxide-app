# Tasks

## 1. Estrutura do Projeto e Banco D1

- [ ] 1.1 Inicializar `package.json`, `tsconfig.json`, `vite.config.ts`, `wrangler.jsonc` (Workers + Static Assets + D1 binding) e `.gitignore` em `Z:\raxide`, verificando que `npm install` e `npm run typecheck` executam sem erros
- [ ] 1.2 Criar migration inicial `migrations/0001_init.sql` com as 5 tabelas (`events`, `participants`, `expenses`, `expense_participants`, `settlement_payments`) e aplicar no D1 local via `wrangler d1 migrations apply --local` confirmando a criação das tabelas

## 2. Motor de Fechamento e Testes Unitários

- [ ] 2.1 Implementar o módulo puro `src/shared/settlement.ts` (rateio por despesa em centavos com distribuição determinística de restos, cálculo de saldos líquidos e algoritmo guloso de minimização de transferências) e verificar tipagem com `npm run typecheck`
- [ ] 2.2 Criar suíte de testes unitários em `src/shared/settlement.test.ts` cobrindo divisão com resto de centavos, exceções por despesa, participantes sem gastos, múltiplos pagadores, empates e invariante `soma(saldos) === 0`, verificando que `npm test` (Vitest) passa com 100% de sucesso

## 3. Backend API (Hono + Cloudflare Workers + Auth Google)

- [ ] 3.1 Implementar autenticação admin (`src/worker/auth.ts`) com validação RS256 do `id_token` Google via JWKS, verificação de `ADMIN_EMAIL`, cookie `HttpOnly` assinado via HMAC-SHA256 e rotas `/api/auth/google`, `/api/auth/me` e `/api/auth/logout`, com testes unitários da validação de sessão
- [ ] 3.2 Implementar rotas administrativas de eventos e participantes (`POST/GET/DELETE /api/admin/events`, `PATCH /api/admin/events/:id/status`, `POST/PATCH/DELETE /api/admin/events/:id/participants`) com testes de integração via `vitest` / `Miniflare` ou `app.request` garantindo proteção 401/403 e conflito 409 ao remover participante com despesas
- [ ] 3.3 Implementar rotas públicas do evento (`/api/events/:eventId`, `POST/PUT/DELETE /api/events/:eventId/expenses`, `PUT/DELETE /api/events/:eventId/settlements/paid`) respeitando `X-Participant-Id`, status `open`/`closed` e conciliação de pagamentos, com testes automatizados dos cenários de permissão

## 4. Frontend (React + Vite + Tailwind)

- [ ] 4.1 Configurar rotas SPA (`/`, `/admin`, `/e/:eventId`) e cliente API tipado em `src/client/`, verificando build de produção com `npm run build`
- [ ] 4.2 Implementar tela `/admin` com botão Google Identity Services, criação de evento (título + participantes + Pix), listagem com cópia do link compartilhável, botão de encerrar/reabrir e exclusão de evento
- [ ] 4.3 Implementar tela pública `/e/:eventId` com modal/seletor de identidade salvo em `localStorage` ("Você está como: Nome — Trocar"), lista e formulário de despesas com checkboxes de exceções, e seção de fechamento ("Quem paga quem", chave Pix copiável e botão "Pago")

## 5. Verificação Final e Preparação para Deploy

- [ ] 5.1 Executar `npm run typecheck`, `npm test` e `npm run build` em sequência e confirmar que todas as verificações passam sem falhas
- [ ] 5.2 Documentar no `README.md` os passos de configuração de variáveis (`GOOGLE_CLIENT_ID`, `ADMIN_EMAIL`, `SESSION_SECRET`), criação do D1 e deploy no Cloudflare para `raxide.casa199.com.br`

## Workflow follow-up

- Após implementar e testar todas as tarefas, arquivar a change `mvp-raxide` no OpenSpec (`/openspec-archive-change`).
