# Spec Delta

## Purpose

Calcula de forma exata em centavos o saldo líquido de cada participante, determina o menor conjunto de transferências para quitar as dívidas e permite acompanhar o status de pagamento via Pix.

## ADDED Requirements

### Requirement: Cálculo exato de saldos em centavos
O sistema SHALL calcular o total pago, o total consumido e o saldo líquido de cada participante em centavos inteiros, distribuindo restos indivisíveis de forma determinística para que a soma de todos os saldos seja sempre zero.

#### Scenario: Divisão com resto de centavos
- **WHEN** uma despesa de R$ 100,00 (10000 centavos) é dividida igualmente entre 3 participantes
- **THEN** o sistema MUST atribuir 3334 centavos ao primeiro participante ordenado e 3333 centavos aos demais, garantindo soma exata de 10000 centavos sem perda ou sobra

#### Scenario: Participante que não acessou o link nem cadastrou gastos
- **WHEN** um participante da lista não cadastrou despesas (total pago igual a zero), mas foi incluído em uma ou mais despesas
- **THEN** o sistema MUST calcular seu saldo líquido como negativo equivalente ao total consumido

### Requirement: Minimização do número de transferências
O sistema SHALL gerar a lista de transferências sugeridas ("de quem", "para quem", "valor em centavos") usando algoritmo de minimização de fluxo de caixa com no máximo `N - 1` transferências para `N` participantes com saldo diferente de zero.

#### Scenario: Múltiplos pagadores e devedores simplificados
- **WHEN** o evento possui 3 ou mais participantes com saldos positivos e negativos
- **THEN** o sistema MUST casar os maiores devedores e credores em centavos até zerar todos os saldos com o menor número de transferências possível

#### Scenario: Evento sem despesas ou com todos os saldos zerados
- **WHEN** não há despesas ou todos os participantes possuem saldo líquido igual a zero
- **THEN** o sistema MUST retornar uma lista vazia de transferências sugeridas

### Requirement: Exibição de chave Pix e marcação de pagamento
O sistema SHALL exibir a chave Pix do recebedor (quando cadastrada) em cada transferência sugerida e permitir marcar ou desmarcar a transferência como "Pago".

#### Scenario: Marcação de transferência como paga
- **WHEN** um participante ou o administrador marca uma transferência sugerida `(fromId, toId, amountCents)` como paga
- **THEN** o sistema MUST persistir o registro de pagamento com timestamp e exibir a transferência com status "Pago" para todos os visitantes do evento

#### Scenario: Desmarcação de pagamento
- **WHEN** um participante ou o administrador desmarca uma transferência previamente marcada como paga
- **THEN** o sistema MUST remover a marcação de pagamento e restaurar o status pendente

#### Scenario: Alteração de despesas invalida marcações obsoletas
- **WHEN** uma despesa é adicionada, editada ou excluída após marcações de pagamento anteriores
- **THEN** o sistema MUST conciliar as transferências recalculadas mantendo como "Pago" apenas transferências idênticas em pagador, recebedor e valor em centavos
