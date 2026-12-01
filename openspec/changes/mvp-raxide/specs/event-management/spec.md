# Spec Delta

## Purpose

Permite que o administrador crie e gerencie eventos, controle o estado aberto ou encerrado e mantenha a lista de participantes com chaves Pix opcionais e links compartilháveis seguros.

## ADDED Requirements

### Requirement: Criação e edição de evento pelo administrador
O sistema SHALL permitir que o administrador autenticado crie um evento informando título, descrição opcional (até 250 caracteres) e lista inicial de participantes, gere um identificador único de alta entropia não enumerável e edite título e descrição na página do evento.

#### Scenario: Evento criado com sucesso
- **WHEN** o administrador envia um título válido, descrição opcional de até 250 caracteres e ao menos um participante
- **THEN** o sistema MUST persistir o evento com status `open`, gerar um identificador único longo (mínimo 120 bits de entropia) e retornar a URL compartilhável do evento

#### Scenario: Tentativa de criar ou editar evento com dados inválidos
- **WHEN** o administrador envia título vazio, descrição com mais de 250 caracteres, lista de participantes vazia (na criação) ou participantes com nomes repetidos (case-insensitive)
- **THEN** o sistema MUST rejeitar a requisição com status HTTP 400

#### Scenario: Edição de título e descrição do evento
- **WHEN** o administrador altera o título ou a descrição (até 250 caracteres) pela página de detalhamento do evento
- **THEN** o sistema MUST atualizar os metadados do evento e retorná-los na consulta pública e administrativa

### Requirement: Listagem e exclusão de eventos pelo administrador
O sistema SHALL permitir que o administrador liste todos os seus eventos e exclua eventos antigos junto com seus dados vinculados.

#### Scenario: Listagem de eventos no painel admin
- **WHEN** o administrador acessa o painel administrativo autenticado
- **THEN** o sistema MUST retornar os eventos ordenados do mais recente para o mais antigo com título, descrição, status, data de criação e link de compartilhamento, permitindo abrir o evento ao clicar no card

#### Scenario: Listagem de rachas do participante na página inicial
- **WHEN** um visitante abre a página inicial `/` em um navegador onde já se identificou em um ou mais eventos
- **THEN** o sistema MUST consultar `POST /api/events/lookup` com os IDs salvos no `localStorage`, exibir os cards existentes na seção "Meus rachas" (sem ações administrativas) e remover do `localStorage` os IDs de eventos que não existam mais

#### Scenario: Exclusão de evento pelo administrador
- **WHEN** o administrador solicita a exclusão de um evento existente
- **THEN** o sistema MUST remover o evento, seus participantes, suas despesas e os registros de pagamento associados

### Requirement: Gestão de participantes e chave Pix
O sistema SHALL permitir que o administrador adicione, edite (nome e chave Pix opcional) ou remova participantes de um evento garantindo unicidade de nomes no evento (case-insensitive), com edição em rascunho na UI e salvamento em lote no rodapé do modal.

#### Scenario: Atualização de participante com chave Pix
- **WHEN** o administrador adiciona um participante ou informa/edita nome e chave Pix de um participante existente e confirma o salvamento
- **THEN** o sistema MUST persistir o nome e a chave Pix e incluí-lo automaticamente nas despesas previamente marcadas para todos (`split_all = 1`)

#### Scenario: Bloqueio de nomes duplicados no evento
- **WHEN** o administrador tenta adicionar ou renomear um participante com um nome já existente no mesmo evento (ignorando maiúsculas/minúsculas e espaços)
- **THEN** o sistema MUST rejeitar a operação com status HTTP 409

#### Scenario: Remoção de participante com despesas ou rateios vinculados
- **WHEN** o administrador confirma a remoção de um participante que possui despesas pagas ou rateios vinculados
- **THEN** o sistema MUST exigir confirmação na UI (com alerta de warning quando houver despesas no próprio nome), remover as despesas pagas por ele, removê-lo dos rateios de terceiros (limpando despesas órfãs) e recalcular o resumo do evento

### Requirement: Autocadastro de participante convidado
O sistema SHALL permitir que um visitante não administrador cadastre seu próprio nome (e chave Pix opcional) ao acessar um evento com status `open` quando não encontrar seu nome na lista, selecionando-o automaticamente após o cadastro.

#### Scenario: Autocadastro em evento aberto
- **WHEN** um visitante envia nome (e opcionalmente chave Pix) pelo fluxo "+ Não estou na lista" / `POST /api/events/:eventId/participants` em um evento com status `open`
- **THEN** o sistema MUST criar o participante, incluí-lo automaticamente nas despesas previamente marcadas para todos (`split_all = 1`), salvar sua identidade no `localStorage` e selecioná-lo imediatamente na interface

#### Scenario: Bloqueio de nome duplicado ou evento encerrado no autocadastro
- **WHEN** um visitante tenta se cadastrar com nome já existente no evento (case-insensitive) ou em um evento com status `closed`
- **THEN** o sistema MUST rejeitar a requisição com status HTTP 409 (nome duplicado) ou HTTP 403 (evento encerrado)

### Requirement: Encerramento e reabertura de evento
O sistema SHALL permitir que o administrador encerre (trave) um evento aberto e o reabra caso precise de ajustes.

#### Scenario: Encerramento de evento aberto
- **WHEN** o administrador aciona o encerramento de um evento com status `open`
- **THEN** o sistema MUST alterar o status do evento para `closed` e bloquear novos cadastros, edições ou exclusões de despesas por participantes comuns

#### Scenario: Reabertura de evento encerrado
- **WHEN** o administrador aciona a reabertura de um evento com status `closed`
- **THEN** o sistema MUST alterar o status do evento para `open`

### Requirement: Acesso público ao evento apenas via identificador longo e visibilidade progressiva
O sistema SHALL permitir a leitura dos dados do evento exclusivamente pelo identificador longo compartilhável, sem listagem pública de eventos, condicionando a exibição na interface à identificação do participante e ao status do evento.

#### Scenario: Evento acessado por não-admin antes da identificação
- **WHEN** um visitante não administrador acessa `/e/<eventId>` sem identidade selecionada
- **THEN** a interface MUST exibir apenas o cabeçalho do evento e a seleção de identidade, ocultando despesas, fechamento e resumo por pessoa

#### Scenario: Evento aberto acessado por participante identificado
- **WHEN** um participante identificado (não-admin) visualiza um evento com status `open`
- **THEN** a interface MUST exibir as despesas do evento e ocultar o fechamento, o resumo por pessoa e o saldo individual até que o evento seja encerrado

#### Scenario: Evento encerrado ou acesso pelo administrador
- **WHEN** o evento possui status `closed` ou o visitante está autenticado como administrador
- **THEN** a interface MUST exibir todas as seções na ordem fixa: **Despesas**, **Fechamento (quem paga quem)** e **Resumo por pessoa**

#### Scenario: Identificador inexistente
- **WHEN** um usuário acessa `/e/<eventId>` com um identificador inválido ou inexistente
- **THEN** o sistema MUST retornar status HTTP 404
