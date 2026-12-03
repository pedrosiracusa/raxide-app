# event-management Specification

## Purpose

Ciclo de vida de eventos no Raxide (criação, edição, listagem, encerramento/reabertura, exclusão), geração de links privados, meta tags Open Graph, cadastro de participantes e gestão de chaves Pix.

## Requirements

### Requirement: Ciclo de vida de eventos pelo administrador

O administrador SHALL poder criar eventos (`POST /api/admin/events`), listar eventos (`GET /api/admin/events`), editar título e descrição (`PATCH /api/admin/events/:eventId`), alternar status `open`/`closed` (`PATCH /api/admin/events/:eventId/status`) e excluir eventos (`DELETE /api/admin/events/:eventId`).

#### Scenario: Criação de evento com link de alta entropia
- **WHEN** o administrador cria um evento com título e lista inicial de participantes
- **THEN** o sistema MUST gerar um identificador de evento não enumerável, persistir evento e participantes no D1 e retornar o evento criado

#### Scenario: Confirmação explícita para fechar ou abrir evento
- **WHEN** o administrador aciona o botão explícito **"Fechar evento"** / **"Abrir evento"** ou o ícone de cadeado no cabeçalho
- **THEN** a interface MUST exibir um `Dialog` de confirmação antes de chamar `PATCH /api/admin/events/:eventId/status`

### Requirement: Gestão administrativa de participantes

O administrador SHALL poder adicionar (`POST /api/admin/events/:eventId/participants`), editar nome e chave Pix (`PATCH /api/admin/events/:eventId/participants/:participantId`) e remover participantes (`DELETE /api/admin/events/:eventId/participants/:participantId`).

#### Scenario: Administrador altera chave Pix já cadastrada
- **WHEN** o administrador envia `PATCH /api/admin/events/:eventId/participants/:participantId` com um novo `pixKey`
- **THEN** o sistema MUST atualizar a chave Pix do participante mesmo que já houvesse uma chave anterior

### Requirement: Autocadastro de participante no evento aberto

Um usuário convidado SHALL poder se cadastrar como novo participante em um evento aberto via `POST /api/events/:eventId/participants`.

#### Scenario: Autocadastro em evento encerrado
- **WHEN** um usuário tenta se cadastrar via `POST /api/events/:eventId/participants` em um evento com `status = "closed"`
- **THEN** o Worker MUST rejeitar com status `403`

### Requirement: Cadastro único da própria chave Pix pelo participante

Um participante não-admin SHALL poder cadastrar sua própria chave Pix uma única vez via `PATCH /api/events/:eventId/participants/:participantId/pix`, inclusive quando o evento estiver fechado (`status = "closed"`).

#### Scenario: Participante cadastra chave Pix pela primeira vez com evento fechado
- **WHEN** um participante envia `PATCH /api/events/:eventId/participants/:participantId/pix` com `X-Participant-Id` igual ao `participantId`, `pixKey` não vazio e o participante ainda não possui `pix_key` cadastrada
- **THEN** o sistema MUST salvar `pix_key` no D1 e retornar status `200` com o participante atualizado, mesmo se o evento estiver `closed`

#### Scenario: Participante tenta alterar chave Pix já cadastrada ou de outra pessoa
- **WHEN** um não-admin envia `PATCH /api/events/:eventId/participants/:participantId/pix` para outro participante ou quando `pix_key` já está preenchida
- **THEN** o Worker MUST rejeitar com status `403` informando que apenas o administrador pode alterar uma chave já cadastrada

### Requirement: Sinalização de chave Pix incorreta pelo participante

Um participante que já possui chave Pix cadastrada SHALL poder sinalizar (e desmarcar) que sua chave está errada via `PATCH /api/events/:eventId/participants/:participantId/pix-error`, inclusive em eventos fechados, para alertar todos os participantes a aguardarem a correção pelo administrador.

#### Scenario: Participante sinaliza que o próprio Pix está errado
- **WHEN** o participante envia `PATCH /api/events/:eventId/participants/:participantId/pix-error` com `X-Participant-Id` igual ao `participantId` e `hasError: true`
- **THEN** o sistema MUST marcar `pix_key_error = 1` no D1 mesmo que o evento esteja `closed`

#### Scenario: Administrador corrige a chave Pix sinalizada
- **WHEN** o administrador atualiza a chave Pix do participante via `PATCH /api/admin/events/:eventId/participants/:participantId` ou diretamente pelo modal "Minha chave Pix" (`PATCH /api/events/:eventId/participants/:participantId/pix` com sessão admin)
- **THEN** o sistema MUST limpar automaticamente `pix_key_error = 0`

#### Scenario: Administrador edita ou remove a própria chave Pix no subheader do evento
- **WHEN** o administrador autenticado clica em "Editar" ao lado da própria chave Pix no subheader e salva um novo valor (ou vazio para remover)
- **THEN** o modal "Minha chave Pix" MUST permitir a edição direta e persistir via `PATCH /api/events/:eventId/participants/:participantId/pix`

### Requirement: Consulta pública de eventos e metadados Open Graph

O sistema SHALL permitir consultar um evento (`GET /api/events/:eventId`), consultar múltiplos eventos salvos localmente (`POST /api/events/lookup`), e injetar `<title>` e meta tags Open Graph dinâmicas em `GET /e/:eventId` mantendo diretivas `noindex`.

#### Scenario: Compartilhamento de link do evento
- **WHEN** um cliente solicita `GET /e/:eventId` para um evento existente
- **THEN** o Worker MUST retornar o HTML com `og:title`, `og:description` e `og:url` escapados para HTML e cabeçalhos `noindex, nofollow, noarchive`
