# expense-tracking Specification

## Purpose

Identificação de participantes no navegador, controle de visibilidade dos detalhes do evento, registro/edição/exclusão de despesas com rateio seletivo e componente centralizado de entrada monetária em `R$`.

## Requirements

### Requirement: Identificação do participante e visibilidade de detalhes

O participante SHALL se identificar na lista do evento (salvando `selectedParticipantId` em `localStorage`), e os detalhes do evento (gastos e resumo) SHALL ser exibidos apenas após identificação ou quando o usuário for administrador.

#### Scenario: Acesso inicial sem identificação e sem sessão admin
- **WHEN** um convidado acessa `/e/:eventId` sem participante selecionado no `localStorage` e sem sessão admin
- **THEN** a interface MUST exibir o seletor de identidade (e opção de autocadastro) antes de mostrar os gastos

### Requirement: Registro, edição e exclusão de despesas com rateio seletivo

Participantes identificados e o administrador SHALL poder lançar (`POST /api/events/:eventId/expenses`, a partir do botão **"Lançar despesa"** no cabeçalho do card **Despesas**), editar (`PUT /api/events/:eventId/expenses/:expenseId`) e excluir (`DELETE /api/events/:eventId/expenses/:expenseId`) despesas em centavos inteiros, escolhendo os participantes incluídos no rateio.

#### Scenario: Restrição de edição e exclusão para não-admin
- **WHEN** um não-admin tenta editar ou excluir uma despesa paga por outro participante ou em um evento `closed`
- **THEN** o sistema MUST bloquear a operação (na UI e retornando `403` no Worker)

### Requirement: Componente centralizado de máscara monetária em R$

A interface SHALL utilizar o componente compartilhado `CurrencyInput` (`src/client/components/ui/CurrencyInput.tsx`) para entrada de valores monetários em `R$`, coberto por testes unitários.

#### Scenario: Limpeza transitória ao focar e restauração ao sair sem digitar
- **WHEN** o campo `CurrencyInput` já possui um valor (ex: `R$ 120,50`) e o usuário foca o campo
- **THEN** o valor exibido MUST ser limpo transitoriamente; se o usuário sair do campo sem digitar novos dígitos válidos, o valor anterior (`R$ 120,50`) MUST ser restaurado

#### Scenario: Digitação de novo valor após focar
- **WHEN** o usuário foca o `CurrencyInput` e digita dígitos numéricos
- **THEN** a máscara MUST formatar o novo valor em `R$` (em centavos) e mantê-lo ao sair do campo
