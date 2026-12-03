# admin-auth Specification

## Purpose

Autenticação do administrador único do Raxide via Google Identity Services, validação server-side de token, gerenciamento de sessão por cookie `HttpOnly` e bypass controlado apenas em ambiente local.

## Requirements

### Requirement: Autenticação do administrador via Google Identity Services

O sistema SHALL autenticar o administrador único usando Google Identity Services (`id_token` RS256), validando assinatura via JWKS do Google, `iss`, `aud`, expiração, `email_verified` e correspondência com `ADMIN_EMAIL`.

#### Scenario: Login Google com e-mail autorizado
- **WHEN** o usuário envia um `id_token` válido para `POST /api/auth/google` com `email` igual a `ADMIN_EMAIL`
- **THEN** o Worker MUST emitir um cookie de sessão `raxide_session` (`HttpOnly`, `SameSite=Lax`, assinado com HMAC-SHA256) e retornar status `200` com `{ email }`

#### Scenario: Login Google com e-mail não autorizado
- **WHEN** o usuário envia um `id_token` válido cujo `email` difere de `ADMIN_EMAIL`
- **THEN** o Worker MUST rejeitar a requisição com status `403` e não emitir cookie de sessão

### Requirement: Gerenciamento de sessão e proteção de rotas administrativas

O sistema SHALL verificar a sessão do administrador em todas as rotas `/api/admin/*` e expor endpoints para consulta de sessão (`/api/auth/me`) e logout (`/api/auth/logout`).

#### Scenario: Acesso a rota administrativa sem sessão válida
- **WHEN** uma requisição sem cookie `raxide_session` válido é enviada para `/api/admin/*`
- **THEN** o Worker MUST responder com status `401`

### Requirement: Login bypass restrito ao desenvolvimento local

O sistema SHALL expor `GET /api/config` e permitir `POST /api/auth/dev-login` apenas quando executado em host local (`localhost`, `127.0.0.1`, `0.0.0.0`) ou quando explicitamente habilitado em ambiente de desenvolvimento.

#### Scenario: Bypass desabilitado em produção
- **WHEN** `POST /api/auth/dev-login` é chamado em domínio de produção sem bypass habilitado
- **THEN** o Worker MUST responder com status `403`
