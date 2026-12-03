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
  - `events (id TEXT PK, title TEXT, description TEXT, status TEXT, settlement_mode TEXT, central_participant_id TEXT, created_at TEXT)`
  - `participants (id TEXT PK, event_id TEXT FK, name TEXT, pix_key TEXT, pix_key_error INTEGER NOT NULL DEFAULT 0)`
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
- **Decisão**: Links de evento usam `crypto.randomUUID()` ou `nanoid(21)` (~126 bits de entropia). Na seleção de identidade no navegador, o `participantId` é salvo em `localStorage` (`raxide:event:<eventId>:participantId`). Nas chamadas `POST/PUT/DELETE /api/events/:eventId/expenses`, `PUT/DELETE /api/events/:eventId/settlements/paid` e `PATCH /api/events/:eventId/participants/:participantId/pix`, o frontend envia o header `X-Participant-Id` (quando não estiver autenticado como Admin).
  - Para despesas, o backend valida se o evento está `open` e se `paid_by_id === X-Participant-Id`.
  - Para autocadastro (`POST /api/events/:eventId/participants`), exige que o evento esteja `open`.
  - Para cadastro da própria chave Pix (`PATCH /api/events/:eventId/participants/:participantId/pix`), permite ao participante quando `X-Participant-Id === participantId` e `pix_key` ainda está vazia, inclusive em eventos `closed`; se já houver chave, apenas o administrador autenticado pode alterá-la ou removê-la (limpando `pix_key_error = 0`).
  - Para sinalização de erro no Pix (`PATCH /api/events/:eventId/participants/:participantId/pix-error`), permite ao próprio participante marcar/desmarcar `pix_key_error` mesmo em eventos `closed`, exibindo pendência visual no fechamento até o administrador corrigir a chave.
- **Rationale**: Atende exatamente ao requisito de acesso baseado em confiança entre amigos sem atrito de login, enquanto impede alterações acidentais em despesas de terceiros e sobrescrita indevida de chaves Pix já cadastradas.

### 5. Algoritmo de Fechamento (`shared/settlement.ts`)
- **Decisão**: Módulo TypeScript puro compartilhado (sem dependências de DOM ou Workers) com duas etapas determinísticas:
  1. **Rateio por despesa**: As despesas são ordenadas por `createdAt` e `id`. Para cada despesa com `K` participantes selecionados, ordena-se por menor quantidade de centavos extras já recebidos (`extraCentCount`, desempatando por `id`), atribuindo `base + 1` aos `remainder` primeiros e `base` aos demais.
  2. **Transferências (`minimized` ou `centralized`)**:
     - No modo `minimized` (padrão): calcula `net = totalPaid - totalOwed`, separa devedores (`net < 0`) e credores (`net > 0`) ordenados por maior valor absoluto e casa `min(|debt|, credit)` iterativamente até zerar todos os saldos.
     - No modo `centralized`: escolhido pelo admin enquanto o evento está `open` (`PATCH /api/admin/events/:eventId/settlement-mode`), todos os participantes com `net < 0` pagam à pessoa central e a pessoa central paga todos com `net > 0` (abatendo valores devidos/a receber pelo saldo líquido). `recommendCentralParticipantId` sugere quem tem saldo diferente de zero e maior saldo positivo a receber.
- **Rationale**: Garante invariante `sum(net) === 0`, no máximo `N - 1` transferências, distribuição justa de centavos de resto entre múltiplos gastos e resultado 100% reproduzível entre backend e testes unitários.

### 6. UI com Componentes Compartilhados, Listagem Reutilizável e Proteção contra Indexação
- **Dialogs e Máscara Monetária**: Toda entrada de dados (criar/editar evento, lançar/editar despesa, gerenciar participantes em rascunho, cadastrar chave Pix) e confirmações de exclusão usam o componente compartilhado `src/client/components/ui/Dialog.tsx` com travamento de rolagem do fundo. Campos de valor em `R$` usam o componente centralizado `src/client/components/ui/CurrencyInput.tsx` (limpa transitoriamente ao focar e restaura o valor anterior ao sair sem digitar).
- **Listagem de Eventos (`EventList` + `Meus rachas`)**: O componente `src/client/components/EventList.tsx` é compartilhado entre o painel admin e a página inicial (`HomePage`), abrindo o evento ao clicar no card. Na `HomePage`, IDs de eventos em que o participante já se identificou (`localStorage`) são consultados via `POST /api/events/lookup` (máximo 30 IDs), limpando automaticamente IDs excluídos.
- **Compartilhamento e Não-indexação (`noindex`)**: `GET /e/:eventId` injeta `<title>` e meta tags Open Graph dinâmicas no HTML; `index.html`, `public/_headers` e o middleware `/api/*` do Worker enviam `noindex, nofollow, noarchive` (sem bloqueio em `robots.txt` para permitir desindexação pelo Googlebot). Na UI, `CopyWhatsAppButton.tsx` copia o resumo formatado por `whatsappSettlement.ts`.

## Risks / Trade-offs

- **[Troca acidental de identidade no navegador]** → Exibir claramente no topo do evento "Você está como: **Nome** (Trocar)" para que qualquer amigo corrija facilmente se selecionar errado.
- **[Mudança de despesas após alguém já ter feito um Pix]** → Ao recalcular transferências, manter `settlement_payments` apenas para triplas idênticas `(from_id, to_id, amount_cents)`; se o valor mudar, a transferência volta a ficar pendente para evitar falsa confirmação.
- **[Cache de chaves JWKS do Google no Worker]** → Se o Google rotacionar chaves, um `kid` desconhecido no header do JWT deve forçar re-fetch do endpoint JWKS antes de rejeitar o token.
- **[Uso de `Secure` no cookie em desenvolvimento local]** → Em `http://localhost`, omitir a flag `Secure` apenas quando a URL da requisição for `http://localhost` ou `127.0.0.1`, mantendo `Secure` obrigatório em produção (`https://`).
