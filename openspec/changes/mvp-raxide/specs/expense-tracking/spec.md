# Spec Delta

## Purpose

Permite que cada amigo se identifique no evento usando o próprio navegador e registre, edite ou remova despesas com suporte a exceções de rateio entre os participantes.

## ADDED Requirements

### Requirement: Seleção de identidade do participante salva localmente
O sistema SHALL solicitar que o visitante selecione quem ele é na lista de participantes na primeira visita ao link do evento e persistir essa escolha no `localStorage` do navegador.

#### Scenario: Primeiro acesso ao link do evento
- **WHEN** um participante não administrador abre `/e/<eventId>` sem identidade salva para aquele evento no `localStorage`
- **THEN** o sistema MUST ocultar as informações do evento e exibir a seleção de participantes da lista para que ele escolha seu nome e salve o `participantId` no `localStorage`

#### Scenario: Retorno posterior no mesmo navegador
- **WHEN** o participante reabre `/e/<eventId>` no mesmo navegador
- **THEN** o sistema MUST restaurar automaticamente sua identidade salva sem exigir nova seleção, mantendo opção visível para trocar de participante caso necessário

### Requirement: Cadastro de despesa com exceções de rateio
O sistema SHALL permitir que um participante identificado (ou o administrador) registre uma despesa em evento aberto informando descrição, valor em centavos maior que zero, quem pagou e quais participantes entram na divisão.

#### Scenario: Despesa padrão dividida entre todos com inclusão automática futura
- **WHEN** um participante ou administrador registra ou edita uma despesa mantendo todos os participantes atuais selecionados
- **THEN** o sistema MUST armazenar o valor em centavos inteiros, marcar a despesa como `split_all = 1` e incluir automaticamente novos participantes adicionados posteriormente ao evento

#### Scenario: Despesa com exceção de participantes
- **WHEN** um participante desmarca um ou mais participantes na criação ou edição da despesa
- **THEN** o sistema MUST dividir o valor dessa despesa apenas entre os participantes mantidos selecionados

#### Scenario: Validação de despesa inválida
- **WHEN** uma despesa é enviada com valor menor ou igual a zero, descrição vazia ou nenhum participante selecionado no rateio
- **THEN** o sistema MUST rejeitar a operação com status HTTP 400

### Requirement: Controle de edição e exclusão de despesas
O sistema SHALL restringir a edição e exclusão de despesas em evento aberto ao próprio pagador da despesa ou ao administrador, e permitir que apenas o administrador edite ou exclua despesas quando o evento estiver encerrado.

#### Scenario: Participante edita ou apaga a própria despesa em evento aberto
- **WHEN** o participante selecionado envia edição ou exclusão de uma despesa cujo pagador é ele mesmo e o evento está `open`
- **THEN** o sistema MUST aplicar a alteração e recalcular o resumo do evento

#### Scenario: Participante tenta editar ou apagar despesa de outra pessoa
- **WHEN** um participante não administrador tenta editar ou excluir uma despesa cujo pagador é outro participante
- **THEN** o sistema MUST rejeitar a requisição com status HTTP 403

#### Scenario: Participante tenta alterar despesa em evento encerrado
- **WHEN** um participante não administrador tenta criar, editar ou excluir uma despesa em um evento com status `closed`
- **THEN** o sistema MUST rejeitar a requisição com status HTTP 403

#### Scenario: Administrador edita ou apaga qualquer despesa
- **WHEN** o administrador autenticado cria, edita ou exclui qualquer despesa do evento
- **THEN** o sistema MUST aplicar a alteração independentemente de quem seja o pagador
