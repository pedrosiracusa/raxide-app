# Tasks

## 1. Estrutura do Projeto e Banco D1

- [x] 1.1 Inicializar `package.json`, `tsconfig.json`, `vite.config.ts`, `wrangler.jsonc` (Workers + Static Assets + D1 binding) e `.gitignore`, verificando que `npm install` e `npm run typecheck` executam sem erros
- [x] 1.2 Criar migration inicial `migrations/0001_init.sql` com as 5 tabelas (`events`, `participants`, `expenses`, `expense_participants`, `settlement_payments`) e aplicar no D1 local via `wrangler d1 migrations apply --local` confirmando a criação das tabelas

## 2. Motor de Fechamento e Testes Unitários

- [x] 2.1 Implementar o módulo puro `src/shared/settlement.ts` (rateio por despesa em centavos com distribuição determinística de restos, cálculo de saldos líquidos e algoritmo guloso de minimização de transferências) e verificar tipagem com `npm run typecheck`
- [x] 2.2 Criar suíte de testes unitários em `src/shared/settlement.test.ts` cobrindo divisão com resto de centavos, exceções por despesa, participantes sem gastos, múltiplos pagadores, empates e invariante `soma(saldos) === 0`, verificando que `npm test` (Vitest) passa com 100% de sucesso

## 3. Backend API (Hono + Cloudflare Workers + Auth Google)

- [x] 3.1 Implementar autenticação admin (`src/worker/auth.ts`) com validação RS256 do `id_token` Google via JWKS, verificação de `ADMIN_EMAIL`, cookie `HttpOnly` assinado via HMAC-SHA256 e rotas `/api/auth/google`, `/api/auth/me`, `/api/auth/logout` e `/api/auth/dev-login` (restrita a dev local), com testes unitários da validação de sessão
- [x] 3.2 Implementar rotas administrativas de eventos e participantes (`POST/GET/DELETE /api/admin/events`, `PATCH /api/admin/events/:id`, `PATCH /api/admin/events/:id/status`, `POST/PATCH/DELETE /api/admin/events/:id/participants`) com testes de integração em `src/worker/index.test.ts` garantindo proteção 401/403 e redistribuição/remoção de despesas ao excluir participante
- [x] 3.3 Implementar rotas públicas do evento (`GET /api/events/:eventId`, `POST /api/events/lookup`, `POST /api/events/:eventId/participants`, `PATCH /api/events/:eventId/participants/:participantId/pix`, `PATCH /api/events/:eventId/participants/:participantId/pix-error`, `POST/PUT/DELETE /api/events/:eventId/expenses`, `PUT/DELETE /api/events/:eventId/settlements/paid` e `GET /e/:eventId` com Open Graph) respeitando `X-Participant-Id`, status `open`/`closed`, cadastro único de Pix, sinalização de Pix errado e conciliação de pagamentos

## 4. Frontend (React + Vite + Tailwind)

- [x] 4.1 Configurar rotas SPA (`/`, `/admin`, `/e/:eventId`) e cliente API tipado em `src/client/`, verificando build de produção com `npm run build`
- [x] 4.2 Implementar tela `/admin` com botão Google Identity Services, criação de evento (título + descrição + participantes + Pix), listagem com cópia do link compartilhável, botão de encerrar/reabrir e exclusão de evento
- [x] 4.3 Implementar tela pública `/e/:eventId` com modal/seletor de identidade salvo em `localStorage`, autocadastro de convidado, cadastro único da própria chave Pix, modal "Minha chave Pix" (para sinalizar Pix errado como participante ou editar diretamente como admin), formulário de despesas com `CurrencyInput` (máscara `R$`) e checkboxes de exceções, e seção de fechamento ("Quem paga quem", alerta de pendência quando Pix está errado, chave Pix copiável, botão "Pago" e cópia para WhatsApp)

## 5. Verificação Final e Preparação para Deploy

- [x] 5.1 Executar `npm run typecheck`, `npm test` e `npm run build` em sequência e confirmar que todas as verificações passam sem falhas
- [x] 5.2 Documentar no `README.md` os passos de configuração de variáveis (`GOOGLE_CLIENT_ID`, `ADMIN_EMAIL`, `SESSION_SECRET`), criação do D1 e deploy no Cloudflare para `raxide.casa199.com.br`

## Workflow follow-up

- Após implementar e testar todas as tarefas, arquivar a change `mvp-raxide` no OpenSpec (`/openspec-archive-change`).
