# Spec Delta

## Purpose

Calcula de forma exata em centavos o saldo líquido de cada participante, determina o menor conjunto de transferências para quitar as dívidas e permite acompanhar o status de pagamento via Pix.

## ADDED Requirements

### Requirement: Cálculo exato de saldos em centavos
O sistema SHALL calcular o total pago, o total consumido e o saldo líquido de cada participante em centavos inteiros, distribuindo restos indivisíveis de forma determinística e equilibrada entre as despesas para que a soma de todos os saldos seja sempre zero.

#### Scenario: Divisão com resto de centavos
- **WHEN** uma despesa de R$ 100,00 (10000 centavos) é dividida igualmente entre 3 participantes
- **THEN** o sistema MUST atribuir 3334 centavos ao participante com menos centavos extras recebidos até então (desempatando por `id`) e 3333 centavos aos demais, garantindo soma exata de 10000 centavos sem perda ou sobra

#### Scenario: Equilíbrio de restos entre múltiplas despesas
- **WHEN** múltiplas despesas com resto são divididas pelo mesmo grupo de participantes
- **THEN** o sistema MUST distribuir os centavos extras de forma rotativa entre os participantes para evitar acúmulo desigual de centavos em apenas parte do grupo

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

### Requirement: Exibição de chave Pix, ordenação, marcação de pagamento e cópia para WhatsApp
O sistema SHALL exibir a chave Pix do recebedor (quando cadastrada), ordenar e destacar as transferências envolvendo o usuário identificado (pagamentos primeiro, depois recebimentos), restringir a marcação de "Pago" aos envolvidos ou ao administrador e oferecer cópia formatada para WhatsApp.

#### Scenario: Marcação de transferência como paga por envolvido ou administrador
- **WHEN** o pagador (`fromId`), o recebedor (`toId`) ou o administrador marca uma transferência sugerida `(fromId, toId, amountCents)` como paga
- **THEN** o sistema MUST persistir o registro de pagamento com timestamp e exibir a transferência com status "Pago"

#### Scenario: Tentativa de marcação por terceiro não envolvido
- **WHEN** um participante não administrador tenta marcar ou desmarcar uma transferência em que não é pagador nem recebedor (ou sem identificação)
- **THEN** o sistema MUST rejeitar a operação com status HTTP 403 e não exibir botão interativo na interface

#### Scenario: Desmarcação de pagamento
- **WHEN** o pagador, o recebedor ou o administrador desmarca uma transferência previamente marcada como paga
- **THEN** o sistema MUST remover a marcação de pagamento e restaurar o status pendente

#### Scenario: Cópia do fechamento formatado para WhatsApp
- **WHEN** o usuário aciona a cópia para WhatsApp no fechamento
- **THEN** o sistema MUST gerar o texto com pagadores agrupados em ordem alfabética (sem negrito nos nomes), chaves Pix consolidadas ao final e o link do evento

#### Scenario: Alteração de despesas invalida marcações obsoletas
- **WHEN** uma despesa é adicionada, editada ou excluída após marcações de pagamento anteriores
- **THEN** o sistema MUST conciliar as transferências recalculadas mantendo como "Pago" apenas transferências idênticas em pagador, recebedor e valor em centavos
