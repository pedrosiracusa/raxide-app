# Spec Delta

## Purpose

Garante que apenas o administrador autorizado possa criar, gerenciar e encerrar eventos no Raxide por meio de autenticação Google validada no servidor.

## ADDED Requirements

### Requirement: Login do administrador com Google
O sistema SHALL autenticar o administrador via Google Identity Services validando a assinatura criptográfica do `id_token`, o `aud` (Client ID), a expiração e a verificação de e-mail no servidor.

#### Scenario: Login bem-sucedido do administrador autorizado
- **WHEN** o usuário conclui o login com Google e envia um `id_token` válido cujo `email` verificado corresponde ao `ADMIN_EMAIL` configurado
- **THEN** o servidor MUST emitir um cookie de sessão `HttpOnly`, `Secure`, `SameSite=Lax` assinado e retornar status HTTP 200 com os dados básicos da sessão admin

#### Scenario: Tentativa de login com e-mail não autorizado
- **WHEN** o usuário envia um `id_token` válido do Google cujo `email` não corresponde ao `ADMIN_EMAIL`
- **THEN** o servidor MUST rejeitar a autenticação com status HTTP 403 e não criar cookie de sessão

#### Scenario: Token Google inválido ou expirado
- **WHEN** o cliente envia um `id_token` ausente, malformado, expirado ou com `aud` divergente
- **THEN** o servidor MUST rejeitar a requisição com status HTTP 401

### Requirement: Proteção de rotas administrativas
O sistema SHALL exigir um cookie de sessão administrativa válido para todas as operações exclusivas do administrador.

#### Scenario: Acesso administrativo sem sessão válida
- **WHEN** uma requisição é feita para uma rota administrativa sem cookie de sessão ou com assinatura inválida/expirada
- **THEN** o servidor MUST responder com status HTTP 401

### Requirement: Logout do administrador
O sistema SHALL permitir que o administrador encerre sua sessão limpando o cookie de autenticação.

#### Scenario: Encerramento de sessão admin
- **WHEN** o administrador solicita logout
- **THEN** o servidor MUST invalidar/remover o cookie de sessão e responder com status HTTP 200
