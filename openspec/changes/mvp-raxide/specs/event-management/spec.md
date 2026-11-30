# Spec Delta

## Purpose

Permite que o administrador crie e gerencie eventos, controle o estado aberto ou encerrado e mantenha a lista de participantes com chaves Pix opcionais e links compartilháveis seguros.

## ADDED Requirements

### Requirement: Criação de evento pelo administrador
O sistema SHALL permitir que o administrador autenticado crie um evento informando título e lista inicial de participantes, gerando um identificador único de alta entropia não enumerável.

#### Scenario: Evento criado com sucesso
- **WHEN** o administrador envia um título válido e ao menos um participante
- **THEN** o sistema MUST persistir o evento com status `open`, gerar um identificador único longo (mínimo 120 bits de entropia) e retornar a URL compartilhável do evento

#### Scenario: Tentativa de criar evento sem título ou sem participantes
- **WHEN** o administrador envia um título vazio ou lista de participantes vazia
- **THEN** o sistema MUST rejeitar a requisição com status HTTP 400

### Requirement: Listagem e exclusão de eventos pelo administrador
O sistema SHALL permitir que o administrador liste todos os seus eventos e exclua eventos antigos junto com seus dados vinculados.

#### Scenario: Listagem de eventos no painel admin
- **WHEN** o administrador acessa o painel administrativo autenticado
- **THEN** o sistema MUST retornar os eventos ordenados do mais recente para o mais antigo com título, status, data de criação e link de compartilhamento

#### Scenario: Exclusão de evento pelo administrador
- **WHEN** o administrador solicita a exclusão de um evento existente
- **THEN** o sistema MUST remover o evento, seus participantes, suas despesas e os registros de pagamento associados

### Requirement: Gestão de participantes e chave Pix
O sistema SHALL permitir que o administrador adicione ou remova participantes de um evento e cadastre ou atualize a chave Pix opcional de cada participante.

#### Scenario: Atualização de participante com chave Pix
- **WHEN** o administrador adiciona um participante ou informa uma chave Pix para um participante existente
- **THEN** o sistema MUST persistir o nome e a chave Pix e exibi-los na visualização pública do evento

#### Scenario: Impedir remoção de participante com despesas vinculadas
- **WHEN** o administrador tenta remover um participante que já é pagador de alguma despesa ou participa de algum rateio registrado
- **THEN** o sistema MUST rejeitar a remoção com status HTTP 409 informando que há despesas vinculadas

### Requirement: Encerramento e reabertura de evento
O sistema SHALL permitir que o administrador encerre (trave) um evento aberto e o reabra caso precise de ajustes.

#### Scenario: Encerramento de evento aberto
- **WHEN** o administrador aciona o encerramento de um evento com status `open`
- **THEN** o sistema MUST alterar o status do evento para `closed` e bloquear novos cadastros, edições ou exclusões de despesas por participantes comuns

#### Scenario: Reabertura de evento encerrado
- **WHEN** o administrador aciona a reabertura de um evento com status `closed`
- **THEN** o sistema MUST alterar o status do evento para `open`

### Requirement: Acesso público ao evento apenas via identificador longo
O sistema SHALL permitir a leitura dos dados do evento exclusivamente pelo identificador longo compartilhável, sem listagem pública de eventos.

#### Scenario: Evento acessado com identificador válido
- **WHEN** qualquer usuário acessa o link `/e/<eventId>` com um identificador existente
- **THEN** o sistema MUST carregar os dados do evento, participantes, despesas e resumo de fechamento

#### Scenario: Identificador inexistente
- **WHEN** um usuário acessa `/e/<eventId>` com um identificador inválido ou inexistente
- **THEN** o sistema MUST retornar status HTTP 404
