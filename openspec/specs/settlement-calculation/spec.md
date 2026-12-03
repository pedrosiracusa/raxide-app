# settlement-calculation Specification

## Purpose

Cálculo determinístico de rateios e saldos líquidos em centavos, algoritmo de minimização de transferências, marcação manual de pagamentos e resumo formatado para WhatsApp.

## Requirements

### Requirement: Cálculo determinístico de rateio e minimização de transferências

O módulo compartilhado `src/shared/settlement.ts` SHALL calcular rateios por despesa em centavos inteiros com distribuição determinística de restos de centavos, garantindo a invariante `soma(saldos) === 0` e gerando as transferências conforme o modo configurado do evento (`minimized` ou `centralized`).

#### Scenario: Divisão com resto de centavos entre múltiplas despesas
- **WHEN** despesas têm valores não divisíveis exatamente pelo número de participantes do rateio
- **THEN** os centavos extras MUST ser distribuídos de forma determinística e justa entre os participantes, mantendo a soma exata das despesas

#### Scenario: Divisão centralizada em um participante escolhido pelo administrador
- **WHEN** o administrador configura `settlementMode = "centralized"` com um `centralParticipantId` válido via `PATCH /api/admin/events/:eventId/settlement-mode` enquanto o evento está `open`
- **THEN** o sistema MUST gerar apenas transferências entre cada participante com saldo diferente de zero e a pessoa central (abatendo valores devidos/a receber pelo saldo líquido de cada um)

#### Scenario: Bloqueio de alteração do modo de divisão após o fechamento
- **WHEN** o evento está com `status = "closed"` e o administrador envia `PATCH /api/admin/events/:eventId/settlement-mode`
- **THEN** o Worker MUST rejeitar com status `403` e a interface não deve exibir o seletor de modo de divisão

#### Scenario: Recomendação automática da melhor pessoa central e confirmação na UI
- **WHEN** o administrador seleciona divisão centralizada ou altera a pessoa central enquanto o evento está `open`
- **THEN** o sistema SHALL recomendar o participante com saldo diferente de zero e maior saldo positivo a receber (independentemente de possuir chave Pix) e exigir confirmação via `Dialog` antes de recalcular as transferências sem recarregar a página

### Requirement: Visibilidade do fechamento e marcação de transferências pagas

O fechamento e o resumo individual SHALL ser visíveis para o administrador em qualquer status e para participantes quando `status === "closed"`. Participantes envolvidos na transferência (`fromId` ou `toId`) e o administrador SHALL poder marcar/desmarcar como paga via `PUT/DELETE /api/events/:eventId/settlements/paid`.

#### Scenario: Conciliação de pagamentos após alteração de despesas
- **WHEN** as despesas são alteradas e uma transferência mantém exatamente `(fromId, toId, amountCents)`
- **THEN** o status de pago MUST ser preservado; se o valor ou participantes mudarem, a transferência volta a ficar pendente

#### Scenario: Pendência visual quando o recebedor sinaliza chave Pix incorreta
- **WHEN** uma transferência não paga tem `toPixKeyError === true`
- **THEN** a interface MUST exibir alerta visual para todos os participantes não realizarem o pagamento ainda, ocultar o botão de copiar Pix e bloquear a marcação como pago até a correção pelo administrador

### Requirement: Detalhamento por pessoa em tela de overlay

O card **Fechamento** SHALL disponibilizar um botão **"Detalhamento por pessoa"** na parte inferior que abre uma tela de overlay de página inteira (`OverlayScreen`) exibindo, para cada participante, o nome na primeira linha, `Pagou R$ X · Sua parte R$ Y` alinhado à direita na linha abaixo e o resultado (`Recebe R$ Z`, `Paga R$ Z` ou `Quitado`) alinhado à direita na terceira linha.

### Requirement: Resumo de fechamento para WhatsApp

O sistema SHALL disponibilizar cópia formatada do resumo de transferências (incluindo chaves Pix e status de pagamento) para compartilhamento no WhatsApp.

#### Scenario: Cópia do resumo pelo usuário
- **WHEN** o usuário aciona o botão `CopyWhatsAppButton` na seção de fechamento
- **THEN** o texto formatado gerado por `whatsappSettlement.ts` MUST ser copiado para a área de transferência
