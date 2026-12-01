# Design

## Context

O Raxide é um web app greenfield que será publicado em `raxide.casa199.com.br` dentro da infraestrutura Cloudflare existente do administrador, mantendo custo zero (100% free tier) e modelo de dados enxuto (veja `proposal.md` para motivação e as specs em `specs/` para requisitos funcionais).

Restrições principais:
- Execução em **Cloudflare Workers** (sem runtime Node completo; usar Web Crypto API e `fetch` nativos).
- Persistência em **Cloudflare D1 (SQLite)** com volume mínimo de registros.
- Frontend e backend servidos na mesma origem (`raxide.casa199.com.br`) para evitar problemas de CORS e simplificar cookies `HttpOnly`.

## Goals / Non-Goals

**Goals:**
- Servir frontend SPA (React + Vite + Tailwind) e API REST (`/api/*`) em um único Worker usando **Cloudflare Workers Static Assets**.
- Validar o `id_token` do Google Identity Services no Worker usando as chaves públicas JWKS do Google e emitir cookie de sessão `HttpOnly` assinado via HMAC-SHA256.
- Garantir exatidão matemática absoluta em centavos no módulo compartilhado de fechamento (`settlement.ts`), com testes unitários abrangentes em **Vitest**.
- Manter o schema D1 mínimo (5 tabelas) com `ON DELETE CASCADE` para remoção limpa de eventos antigos.

**Non-Goals:**
- Contas ou cadastro de senha para participantes comuns (acesso via link longo + `localStorage`).
- Integração automática com API bancária/PSP para confirmar Pix (marcação de "Pago" é manual).
- Suporte offline / sincronização complexa (PWA ou IndexedDB).
- Múltiplas moedas (MVP opera exclusivamente em BRL / centavos inteiros).

## Decisions

### 1. Cloudflare Workers + Static Assets + Hono (único deploy)
- **Decisão**: Usar um único projeto Cloudflare Worker com `assets` configurado no `wrangler.toml` (ou `wrangler.jsonc`) apontando para o build do Vite (`dist/`), com `run_worker_first = ["/api/*"]` ou roteamento SPA fallback para rotas do React (`/`, `/admin`, `/e/:id`).
- **Alternativas consideradas**:
  - *Cloudflare Pages + Functions*: Funciona bem, mas a Cloudflare recomenda Workers com Static Assets como modelo unificado atual, com configuração simples de custom domain (`raxide.casa199.com.br`).
  - *Vercel + Banco externo (Supabase/Turso)*: Introduz latência de rede entre Vercel e banco externo e exige gerenciar outro provedor além do domínio na Cloudflare.

### 2. Banco de dados Cloudflare D1 (SQLite) com 5 tabelas
- **Decisão**: Schema relacional simples com valores monetários sempre em `INTEGER` (`amount_cents`):
  - `events (id TEXT PK, title TEXT, description TEXT, status TEXT, created_at TEXT)`
  - `participants (id TEXT PK, event_id TEXT FK, name TEXT, pix_key TEXT)`
  - `expenses (id TEXT PK, event_id TEXT FK, paid_by_id TEXT FK, description TEXT, amount_cents INTEGER, created_at TEXT, split_all INTEGER DEFAULT 0)`
  - `expense_participants (expense_id TEXT FK, participant_id TEXT FK, PK(expense_id, participant_id))`
  - `settlement_payments (id TEXT PK, event_id TEXT FK, from_id TEXT FK, to_id TEXT FK, amount_cents INTEGER, paid_at TEXT, UNIQUE(event_id, from_id, to_id, amount_cents))`
- **Rationale**: `ON DELETE CASCADE` em `event_id` permite apagar eventos antigos com um único `DELETE FROM events WHERE id = ?`. A constraint `UNIQUE(event_id, from_id, to_id, amount_cents)` permite conciliar pagamentos já marcados quando despesas não alteram aquela transferência específica.

### 3. Autenticação Admin via Google Identity Services + Cookie HMAC-SHA256
- **Decisão**:
  - Frontend carrega o script do Google Identity Services (`https://accounts.google.com/gsi/client`) usando `VITE_GOOGLE_CLIENT_ID`.
  - Ao receber `credential` (`id_token`), o frontend faz `POST /api/auth/google`.
  - O Worker busca as chaves públicas JWKS em `https://www.googleapis.com/oauth2/v3/certs` (com cache em memória/Cache API respeitando `Cache-Control`), valida a assinatura RS256 via `crypto.subtle.verify`, verifica `iss`, `aud === GOOGLE_CLIENT_ID`, `exp`, `email_verified === true` e `email.toLowerCase() === ADMIN_EMAIL.toLowerCase()`.
  - Se autorizado, o Worker grava cookie `raxide_session` (`HttpOnly; Secure; SameSite=Lax; Path=/`) assinado com HMAC-SHA256 usando secret `SESSION_SECRET`.
- **Alternativas consideradas**:
  - *Cloudflare Access*: Exige configuração externa no painel Zero Trust e altera o fluxo caso mude de domínio. OAuth direto no app é autocontido e portável.

### 4. Autorização leve de Participantes
- **Decisão**: Links de evento usam `crypto.randomUUID()` ou `nanoid(21)` (~126 bits de entropia). Na seleção de identidade no navegador, o `participantId` é salvo em `localStorage` (`raxide:event:<eventId>:participantId`). Nas chamadas `POST/PUT/DELETE /api/events/:eventId/expenses`, o frontend envia o header `X-Participant-Id` (quando não estiver autenticado como Admin), e o backend valida se o evento está `open` e se `paid_by_id === X-Participant-Id`.
- **Rationale**: Atende exatamente ao requisito de acesso baseado em confiança entre amigos sem atrito de login, enquanto impede alterações acidentais em despesas de terceiros na UI e no backend.

### 5. Algoritmo de Fechamento (`shared/settlement.ts`)
- **Decisão**: Módulo TypeScript puro compartilhado (sem dependências de DOM ou Workers) com duas etapas determinísticas:
  1. **Rateio por despesa**: As despesas são ordenadas por `createdAt` e `id`. Para cada despesa com `K` participantes selecionados, ordena-se por menor quantidade de centavos extras já recebidos (`extraCentCount`, desempatando por `id`), atribuindo `base + 1` aos `remainder` primeiros e `base` aos demais.
  2. **Minimização de transferências**: Calcula `net = totalPaid - totalOwed` para cada participante. Separa devedores (`net < 0`) e credores (`net > 0`), ordenados por maior valor absoluto (com desempate determinístico por `id`), casando `min(|debt|, credit)` iterativamente até zerar todos os saldos.
- **Rationale**: Garante invariante `sum(net) === 0`, no máximo `N - 1` transferências, distribuição justa de centavos de resto entre múltiplos gastos e resultado 100% reproduzível entre backend e testes unitários.

### 6. UI com Dialog Compartilhado, Listagem Reutilizável e Proteção contra Indexação
- **Dialogs**: Toda entrada de dados (criar/editar evento, lançar/editar despesa, gerenciar participantes em rascunho) e confirmações de exclusão usam o componente compartilhado `src/client/components/ui/Dialog.tsx` com travamento de rolagem do fundo.
- **Listagem de Eventos (`EventList` + `Meus rachas`)**: O componente `src/client/components/EventList.tsx` é compartilhado entre o painel admin e a página inicial (`HomePage`), abrindo o evento ao clicar no card. Na `HomePage`, IDs de eventos em que o participante já se identificou (`localStorage`) são consultados via `POST /api/events/lookup` (máximo 30 IDs), limpando automaticamente IDs excluídos.
- **Não-indexação (`noindex`)**: `index.html`, `public/_headers` e o middleware `/api/*` do Worker enviam `noindex, nofollow, noarchive` (sem bloqueio em `robots.txt` para permitir desindexação pelo Googlebot).

## Risks / Trade-offs

- **[Troca acidental de identidade no navegador]** → Exibir claramente no topo do evento "Você está como: **Nome** (Trocar)" para que qualquer amigo corrija facilmente se selecionar errado.
- **[Mudança de despesas após alguém já ter feito um Pix]** → Ao recalcular transferências, manter `settlement_payments` apenas para triplas idênticas `(from_id, to_id, amount_cents)`; se o valor mudar, a transferência volta a ficar pendente para evitar falsa confirmação.
- **[Cache de chaves JWKS do Google no Worker]** → Se o Google rotacionar chaves, um `kid` desconhecido no header do JWT deve forçar re-fetch do endpoint JWKS antes de rejeitar o token.
- **[Uso de `Secure` no cookie em desenvolvimento local]** → Em `http://localhost`, omitir a flag `Secure` apenas quando a URL da requisição for `http://localhost` ou `127.0.0.1`, mantendo `Secure` obrigatório em produção (`https://`).
