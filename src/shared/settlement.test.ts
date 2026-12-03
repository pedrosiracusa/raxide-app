import { describe, expect, it } from "vitest";
import { calculateEventSummary, recommendCentralParticipantId } from "./settlement";
import type { Expense, Participant, SettlementPaymentRecord } from "./types";

function makeParticipant(id: string, name: string, pixKey: string | null = null): Participant {
  return { id, eventId: "evt-1", name, pixKey };
}

function makeExpense(
  id: string,
  paidById: string,
  amountCents: number,
  splitAmongIds: string[],
  description = "Item",
): Expense {
  return {
    id,
    eventId: "evt-1",
    paidById,
    description,
    amountCents,
    createdAt: "2026-11-30T12:00:00.000Z",
    splitAmongIds,
  };
}

describe("calculateEventSummary", () => {
  it("retorna saldos zerados e nenhuma transferência quando não há despesas", () => {
    const participants = [makeParticipant("p1", "Ana"), makeParticipant("p2", "Beto")];
    const summary = calculateEventSummary(participants, []);

    expect(summary.totalSpentCents).toBe(0);
    expect(summary.transfers).toEqual([]);
    expect(summary.balances.every((b) => b.netCents === 0)).toBe(true);
  });

  it("distribui restos de centavos deterministicamente sem perder ou sobrar 1 centavo", () => {
    const participants = [
      makeParticipant("p1", "Ana", "ana@pix"),
      makeParticipant("p2", "Beto"),
      makeParticipant("p3", "Caio"),
    ];
    const expenses = [makeExpense("e1", "p1", 10000, ["p1", "p2", "p3"], "Churrasco")];

    const summary = calculateEventSummary(participants, expenses);

    expect(summary.totalSpentCents).toBe(10000);
    // p1: 3334, p2: 3333, p3: 3333
    const b1 = summary.balances.find((b) => b.participantId === "p1")!;
    const b2 = summary.balances.find((b) => b.participantId === "p2")!;
    const b3 = summary.balances.find((b) => b.participantId === "p3")!;

    expect(b1.totalOwedCents).toBe(3334);
    expect(b2.totalOwedCents).toBe(3333);
    expect(b3.totalOwedCents).toBe(3333);

    const netSum = summary.balances.reduce((acc, b) => acc + b.netCents, 0);
    expect(netSum).toBe(0);

    expect(summary.transfers).toHaveLength(2);
    expect(summary.transfers.reduce((acc, t) => acc + t.amountCents, 0)).toBe(6666);
    expect(summary.transfers.every((t) => t.toId === "p1" && t.toPixKey === "ana@pix")).toBe(true);
  });

  it("suporta exceções por despesa e participantes que não cadastraram gastos", () => {
    const participants = [
      makeParticipant("p1", "Ana"),
      makeParticipant("p2", "Beto"),
      makeParticipant("p3", "Caio (não bebe)"),
      makeParticipant("p4", "Dani (não entrou no link)"),
    ];

    const expenses = [
      // Carne: R$ 200,00 dividido entre todos os 4 (50,00 cada)
      makeExpense("e1", "p1", 20000, ["p1", "p2", "p3", "p4"], "Carne"),
      // Cerveja: R$ 90,00 dividido entre p1, p2 e p4 (30,00 cada) — p3 fora
      makeExpense("e2", "p2", 9000, ["p1", "p2", "p4"], "Cerveja"),
    ];

    const summary = calculateEventSummary(participants, expenses);

    expect(summary.totalSpentCents).toBe(29000);

    const byId = new Map(summary.balances.map((b) => [b.participantId, b]));
    // p1 pagou 20000, consumiu 5000 + 3000 = 8000 => +12000
    expect(byId.get("p1")?.netCents).toBe(12000);
    // p2 pagou 9000, consumiu 5000 + 3000 = 8000 => +1000
    expect(byId.get("p2")?.netCents).toBe(1000);
    // p3 pagou 0, consumiu 5000 => -5000
    expect(byId.get("p3")?.netCents).toBe(-5000);
    // p4 pagou 0, consumiu 5000 + 3000 = 8000 => -8000
    expect(byId.get("p4")?.netCents).toBe(-8000);

    expect(summary.balances.reduce((acc, b) => acc + b.netCents, 0)).toBe(0);
    // Máximo N - 1 = 3 transferências
    expect(summary.transfers.length).toBeLessThanOrEqual(3);
    // Verifica que todas as transferências liquidam exatamente os saldos
    const simulated = new Map(summary.balances.map((b) => [b.participantId, b.netCents]));
    for (const t of summary.transfers) {
      simulated.set(t.fromId, (simulated.get(t.fromId) ?? 0) + t.amountCents);
      simulated.set(t.toId, (simulated.get(t.toId) ?? 0) - t.amountCents);
    }
    expect(Array.from(simulated.values()).every((v) => v === 0)).toBe(true);
  });

  it("concilia marcações de pagamento apenas para transferências idênticas", () => {
    const participants = [makeParticipant("p1", "Ana"), makeParticipant("p2", "Beto")];
    const expenses = [makeExpense("e1", "p1", 5000, ["p1", "p2"])];
    const paidRecords: SettlementPaymentRecord[] = [
      {
        id: "sp1",
        eventId: "evt-1",
        fromId: "p2",
        toId: "p1",
        amountCents: 2500,
        paidAt: "2026-11-30T13:00:00.000Z",
      },
      {
        id: "sp2",
        eventId: "evt-1",
        fromId: "p2",
        toId: "p1",
        amountCents: 9999,
        paidAt: "2026-11-30T12:00:00.000Z",
      },
    ];

    const summary = calculateEventSummary(participants, expenses, paidRecords);
    expect(summary.transfers).toHaveLength(1);
    expect(summary.transfers[0].isPaid).toBe(true);
    expect(summary.transfers[0].paidAt).toBe("2026-11-30T13:00:00.000Z");
  });

  it("minimiza corretamente quando todos os saldos se anulam após múltiplas despesas", () => {
    const participants = [
      makeParticipant("p1", "Ana"),
      makeParticipant("p2", "Beto"),
      makeParticipant("p3", "Caio"),
    ];
    const expenses = [
      makeExpense("e1", "p1", 3000, ["p1", "p2", "p3"]),
      makeExpense("e2", "p2", 3000, ["p1", "p2", "p3"]),
      makeExpense("e3", "p3", 3000, ["p1", "p2", "p3"]),
    ];

    const summary = calculateEventSummary(participants, expenses);
    expect(summary.transfers).toEqual([]);
    expect(summary.balances.every((b) => b.netCents === 0)).toBe(true);
  });

  it("suporta múltiplos usuários fora de 1 gasto específico, inclusive quando o pagador não entra no rateio", () => {
    const participants = [
      makeParticipant("p1", "Ana"),
      makeParticipant("p2", "Beto"),
      makeParticipant("p3", "Caio"),
      makeParticipant("p4", "Dani"),
    ];
    // p1 paga R$ 100,00 apenas para p2 e p3 (p1 e p4 fora do rateio)
    const expenses = [makeExpense("e1", "p1", 10000, ["p2", "p3"], "Presente")];

    const summary = calculateEventSummary(participants, expenses);
    const byId = new Map(summary.balances.map((b) => [b.participantId, b]));

    expect(byId.get("p1")?.totalPaidCents).toBe(10000);
    expect(byId.get("p1")?.totalOwedCents).toBe(0);
    expect(byId.get("p1")?.netCents).toBe(10000);
    expect(byId.get("p2")?.netCents).toBe(-5000);
    expect(byId.get("p3")?.netCents).toBe(-5000);
    expect(byId.get("p4")?.netCents).toBe(0);

    expect(summary.transfers).toHaveLength(2);
    expect(summary.transfers.some((t) => t.fromId === "p4" || t.toId === "p4")).toBe(false);
  });

  it("suporta múltiplos usuários fora de múltiplos gastos distintos", () => {
    const participants = [
      makeParticipant("p1", "Ana"),
      makeParticipant("p2", "Beto"),
      makeParticipant("p3", "Caio"),
      makeParticipant("p4", "Dani"),
    ];
    const expenses = [
      // e1: p3 e p4 fora -> 6000 para p1 e p2
      makeExpense("e1", "p1", 12000, ["p1", "p2"], "Carne"),
      // e2: p1 fora -> 3000 para p2, p3 e p4
      makeExpense("e2", "p2", 9000, ["p2", "p3", "p4"], "Bebida"),
      // e3: p2 e p3 fora -> 2000 para p1 e p4
      makeExpense("e3", "p3", 4000, ["p1", "p4"], "Sobremesa"),
    ];

    const summary = calculateEventSummary(participants, expenses);
    const byId = new Map(summary.balances.map((b) => [b.participantId, b]));

    expect(summary.totalSpentCents).toBe(25000);
    expect(byId.get("p1")?.netCents).toBe(4000);
    expect(byId.get("p2")?.netCents).toBe(0);
    expect(byId.get("p3")?.netCents).toBe(1000);
    expect(byId.get("p4")?.netCents).toBe(-5000);

    expect(summary.transfers).toHaveLength(2);
    expect(summary.transfers.map((t) => `${t.fromId}->${t.toId}:${t.amountCents}`)).toEqual([
      "p4->p1:4000",
      "p4->p3:1000",
    ]);
  });

  it("mantém saldo zerado e sem transferências para participante fora de todos os gastos", () => {
    const participants = [
      makeParticipant("p1", "Ana"),
      makeParticipant("p2", "Beto"),
      makeParticipant("p3", "Caio (só olhando)"),
    ];
    const expenses = [
      makeExpense("e1", "p1", 6000, ["p1", "p2"], "Pizza"),
      makeExpense("e2", "p2", 4000, ["p1", "p2"], "Refri"),
    ];

    const summary = calculateEventSummary(participants, expenses);
    const byId = new Map(summary.balances.map((b) => [b.participantId, b]));

    expect(byId.get("p1")?.netCents).toBe(1000);
    expect(byId.get("p2")?.netCents).toBe(-1000);
    expect(byId.get("p3")).toMatchObject({
      totalPaidCents: 0,
      totalOwedCents: 0,
      netCents: 0,
    });
    expect(summary.transfers).toHaveLength(1);
    expect(summary.transfers[0]).toMatchObject({
      fromId: "p2",
      toId: "p1",
      amountCents: 1000,
    });
  });

  it("distribui centavos de resto de forma justa entre múltiplas despesas", () => {
    const participants = Array.from({ length: 15 }, (_, idx) =>
      makeParticipant(`p${String(idx + 1).padStart(2, "0")}`, `Pessoa ${idx + 1}`),
    );
    const allIds = participants.map((p) => p.id);

    // 700 + 700 + 70 = 1470 reais divididos igualmente por 15 -> R$ 98,00 exatos para todos
    const expenses = [
      makeExpense("e1", "p01", 70000, allIds, "Aluguel 1"),
      makeExpense("e2", "p02", 70000, allIds, "Aluguel 2"),
      makeExpense("e3", "p03", 7000, allIds, "Taxa"),
    ];

    const summary = calculateEventSummary(participants, expenses);
    expect(summary.totalSpentCents).toBe(147000);
    expect(summary.balances.every((b) => b.totalOwedCents === 9800)).toBe(true);
  });

  describe("divisão centralizada", () => {
    function assertLedgerInvariant(
      summary: ReturnType<typeof calculateEventSummary>,
    ) {
      for (const b of summary.balances) {
        const received = summary.transfers
          .filter((t) => t.toId === b.participantId)
          .reduce((sum, t) => sum + t.amountCents, 0);
        const sent = summary.transfers
          .filter((t) => t.fromId === b.participantId)
          .reduce((sum, t) => sum + t.amountCents, 0);
        expect(received - sent).toBe(b.netCents);
      }
    }

    it("centraliza recebimentos e pagamentos em um participante credor", () => {
      const participants = [
        makeParticipant("p1", "Central", "central@pix"),
        makeParticipant("p2", "Bia", "bia@pix"),
        makeParticipant("p3", "Caio"),
        makeParticipant("p4", "Dani"),
      ];
      // Central pagou R$ 120 por todos (30 each -> Central +90)
      // Bia pagou R$ 80 por todos (20 each -> Bia +60)
      // Totais: Central +40, Bia +10, Caio -50? Vamos conferir:
      // Total = 200 -> cada um deve 50.
      // Central pagou 120 -> net +70
      // Bia pagou 80 -> net +30
      // Caio pagou 0 -> net -50
      // Dani pagou 0 -> net -50
      const expenses = [
        makeExpense("e1", "p1", 12000, ["p1", "p2", "p3", "p4"]),
        makeExpense("e2", "p2", 8000, ["p1", "p2", "p3", "p4"]),
      ];

      const summary = calculateEventSummary(participants, expenses, [], {
        mode: "centralized",
        centralParticipantId: "p1",
      });

      expect(summary.transfers).toEqual([
        expect.objectContaining({ fromId: "p3", toId: "p1", amountCents: 5000 }),
        expect.objectContaining({ fromId: "p4", toId: "p1", amountCents: 5000 }),
        expect.objectContaining({ fromId: "p1", toId: "p2", amountCents: 3000, toPixKey: "bia@pix" }),
      ]);
      assertLedgerInvariant(summary);
    });

    it("abate valores quando alguém pagou para o central mas ainda deve no total", () => {
      const participants = [
        makeParticipant("p1", "Central"),
        makeParticipant("p2", "Bia"),
      ];
      // Central pagou R$ 100 pelos dois (parte de cada: 50)
      // Bia pagou R$ 40 pelos dois (parte de cada: 20)
      // Bia teria R$ 20 a receber do Central, mas deve R$ 50 -> abate e paga R$ 30 ao Central
      const expenses = [
        makeExpense("e1", "p1", 10000, ["p1", "p2"]),
        makeExpense("e2", "p2", 4000, ["p1", "p2"]),
      ];

      const summary = calculateEventSummary(participants, expenses, [], {
        mode: "centralized",
        centralParticipantId: "p1",
      });

      expect(summary.transfers).toHaveLength(1);
      expect(summary.transfers[0]).toMatchObject({
        fromId: "p2",
        toId: "p1",
        amountCents: 3000,
      });
      assertLedgerInvariant(summary);
    });

    it("faz o central pagar quando o participante tem mais a receber do que a pagar", () => {
      const participants = [
        makeParticipant("p1", "Central"),
        makeParticipant("p2", "Bia"),
        makeParticipant("p3", "Caio"),
      ];
      // Central pagou R$ 60 pelos 3 (20 cada)
      // Bia pagou R$ 150 pelos 3 (50 cada) -> Bia pagou 150, deve 70 -> net +80
      // Central pagou 60, deve 70 -> net -10
      // Caio pagou 0, deve 70 -> net -70
      // Caio paga 70 ao Central; Central paga 80 para Bia (usando os 70 + 10 próprios)
      const expenses = [
        makeExpense("e1", "p1", 6000, ["p1", "p2", "p3"]),
        makeExpense("e2", "p2", 15000, ["p1", "p2", "p3"]),
      ];

      const summary = calculateEventSummary(participants, expenses, [], {
        mode: "centralized",
        centralParticipantId: "p1",
      });

      expect(summary.transfers).toEqual([
        expect.objectContaining({ fromId: "p3", toId: "p1", amountCents: 7000 }),
        expect.objectContaining({ fromId: "p1", toId: "p2", amountCents: 8000 }),
      ]);
      assertLedgerInvariant(summary);
    });

    it("funciona quando o participante central tem saldo líquido zero", () => {
      const participants = [
        makeParticipant("p1", "Central"),
        makeParticipant("p2", "Bia"),
        makeParticipant("p3", "Caio"),
      ];
      // Despesa de R$ 100 paga por Bia apenas entre Bia e Caio (Central não participa da despesa, net = 0)
      const expenses = [makeExpense("e1", "p2", 10000, ["p2", "p3"])];

      const summary = calculateEventSummary(participants, expenses, [], {
        mode: "centralized",
        centralParticipantId: "p1",
      });

      expect(summary.transfers).toEqual([
        expect.objectContaining({ fromId: "p3", toId: "p1", amountCents: 5000 }),
        expect.objectContaining({ fromId: "p1", toId: "p2", amountCents: 5000 }),
      ]);
      assertLedgerInvariant(summary);
    });

    it("ignora participantes com saldo zero e retorna vazio quando todos estão empatados", () => {
      const participants = [
        makeParticipant("p1", "Central"),
        makeParticipant("p2", "Bia"),
        makeParticipant("p3", "Caio"),
      ];
      const expenses = [
        makeExpense("e1", "p1", 5000, ["p1", "p2"]),
        makeExpense("e2", "p2", 5000, ["p1", "p2"]),
      ];

      const summary = calculateEventSummary(participants, expenses, [], {
        mode: "centralized",
        centralParticipantId: "p1",
      });

      expect(summary.transfers).toEqual([]);
      assertLedgerInvariant(summary);
    });

    it("preserva marcação de pago na divisão centralizada e faz fallback para mínimo se central não existir", () => {
      const participants = [
        makeParticipant("p1", "Central"),
        makeParticipant("p2", "Bia"),
        makeParticipant("p3", "Caio"),
      ];
      const expenses = [makeExpense("e1", "p2", 10000, ["p2", "p3"])];
      const paid: SettlementPaymentRecord[] = [
        {
          id: "pay-1",
          eventId: "evt-1",
          fromId: "p3",
          toId: "p1",
          amountCents: 5000,
          paidAt: "2026-12-03T10:00:00.000Z",
        },
      ];

      const centralized = calculateEventSummary(participants, expenses, paid, {
        mode: "centralized",
        centralParticipantId: "p1",
      });
      expect(centralized.transfers[0]).toMatchObject({
        fromId: "p3",
        toId: "p1",
        amountCents: 5000,
        isPaid: true,
      });
      expect(centralized.transfers[1]).toMatchObject({
        fromId: "p1",
        toId: "p2",
        amountCents: 5000,
        isPaid: false,
      });

      // Fallback se centralParticipantId for inválido
      const fallback = calculateEventSummary(participants, expenses, [], {
        mode: "centralized",
        centralParticipantId: "inexistente",
      });
      expect(fallback.transfers).toEqual([
        expect.objectContaining({ fromId: "p3", toId: "p2", amountCents: 5000 }),
      ]);
    });

    it("mantém exatidão de centavos com restos de divisão na modalidade centralizada", () => {
      const participants = [
        makeParticipant("p1", "Central"),
        makeParticipant("p2", "Bia"),
        makeParticipant("p3", "Caio"),
      ];
      // 100,00 / 3 = 33,34 (p1) + 33,33 (p2) + 33,33 (p3)
      // 10,00 / 3 = 3,33 (p1) + 3,34 (p2) + 3,33 (p3)
      const expenses = [
        makeExpense("e1", "p1", 10000, ["p1", "p2", "p3"]),
        makeExpense("e2", "p2", 1000, ["p1", "p2", "p3"]),
      ];

      const summary = calculateEventSummary(participants, expenses, [], {
        mode: "centralized",
        centralParticipantId: "p1",
      });

      assertLedgerInvariant(summary);
      expect(summary.balances.reduce((acc, b) => acc + b.netCents, 0)).toBe(0);
    });

    it("garante que toda transferência passe pelo central e cada não-central apareça no máximo uma vez", () => {
      const participants = [
        makeParticipant("p1", "Central", "central@pix"),
        makeParticipant("p2", "Ana", "ana@pix"),
        makeParticipant("p3", "Beto", "beto@pix"),
        makeParticipant("p4", "Caio"),
        makeParticipant("p5", "Dani"),
        makeParticipant("p6", "Eva"),
      ];
      const expenses = [
        makeExpense("e1", "p1", 15000, ["p1", "p2", "p3", "p4", "p5", "p6"]),
        makeExpense("e2", "p2", 9000, ["p1", "p2", "p4"]),
        makeExpense("e3", "p3", 6000, ["p3", "p5", "p6"]),
      ];

      const summary = calculateEventSummary(participants, expenses, [], {
        mode: "centralized",
        centralParticipantId: "p1",
      });

      const nonCentralAppearances = new Map<string, number>();
      for (const t of summary.transfers) {
        expect(t.fromId === "p1" || t.toId === "p1").toBe(true);
        expect(t.fromId).not.toBe(t.toId);
        const otherId = t.fromId === "p1" ? t.toId : t.fromId;
        nonCentralAppearances.set(otherId, (nonCentralAppearances.get(otherId) ?? 0) + 1);
      }
      for (const count of nonCentralAppearances.values()) {
        expect(count).toBe(1);
      }
      assertLedgerInvariant(summary);
    });

    it("propaga toPixKey e toPixKeyError corretamente para o central e recebedores", () => {
      const participants: Participant[] = [
        { id: "p1", eventId: "evt-1", name: "Central", pixKey: "central@pix", pixKeyError: true },
        { id: "p2", eventId: "evt-1", name: "Bia", pixKey: "bia@pix", pixKeyError: false },
        { id: "p3", eventId: "evt-1", name: "Caio", pixKey: null, pixKeyError: false },
      ];
      const expenses = [
        makeExpense("e1", "p2", 9000, ["p1", "p2", "p3"]),
      ];

      const summary = calculateEventSummary(participants, expenses, [], {
        mode: "centralized",
        centralParticipantId: "p1",
      });

      const toCentral = summary.transfers.find((t) => t.toId === "p1")!;
      const toBia = summary.transfers.find((t) => t.toId === "p2")!;

      expect(toCentral.toPixKey).toBe("central@pix");
      expect(toCentral.toPixKeyError).toBe(true);
      expect(toBia.toPixKey).toBe("bia@pix");
      expect(toBia.toPixKeyError).toBe(false);
    });

    it("ordena recebimentos antes dos pagamentos e por maior valor decrescente com desempate por id", () => {
      const participants = [
        makeParticipant("p1", "Central"),
        makeParticipant("p2", "Bia"),
        makeParticipant("p3", "Caio"),
        makeParticipant("p4", "Dani"),
        makeParticipant("p5", "Eva"),
      ];
      // Total = 100 + 80 + 20 = 200 -> 40 cada
      // p1 pagou 20 -> net -20? Não, queremos p1 central:
      // p2 pagou 100 (+60), p3 pagou 80 (+40), p4 pagou 10 (-30), p5 pagou 10 (-30), p1 pagou 0 (-40)
      const expenses = [
        makeExpense("e1", "p2", 10000, ["p1", "p2", "p3", "p4", "p5"]),
        makeExpense("e2", "p3", 8000, ["p1", "p2", "p3", "p4", "p5"]),
        makeExpense("e3", "p4", 1000, ["p1", "p2", "p3", "p4", "p5"]),
        makeExpense("e4", "p5", 1000, ["p1", "p2", "p3", "p4", "p5"]),
      ];

      const summary = calculateEventSummary(participants, expenses, [], {
        mode: "centralized",
        centralParticipantId: "p1",
      });

      // Entradas: p4->p1 (3000), p5->p1 (3000) em ordem de id
      // Saídas: p1->p2 (6000), p1->p3 (4000) em ordem decrescente de valor
      expect(summary.transfers.map((t) => `${t.fromId}->${t.toId}:${t.amountCents}`)).toEqual([
        "p4->p1:3000",
        "p5->p1:3000",
        "p1->p2:6000",
        "p1->p3:4000",
      ]);
      assertLedgerInvariant(summary);
    });
  });

  describe("recommendCentralParticipantId", () => {
    it("recomenda o participante com maior saldo positivo a receber, mesmo sem chave Pix", () => {
      const participants = [
        makeParticipant("p1", "Ana", "ana@pix"),
        makeParticipant("p2", "Beto", null),
        makeParticipant("p3", "Caio", "caio@pix"),
      ];
      // Beto pagou 120 pelos 3 (40 cada -> Beto +80, Ana -40, Caio -40)
      const expenses = [makeExpense("e1", "p2", 12000, ["p1", "p2", "p3"])];
      const summary = calculateEventSummary(participants, expenses);

      expect(recommendCentralParticipantId(summary.balances)).toBe("p2");
    });

    it("evita recomendar participante com saldo zerado quando há participantes ativos", () => {
      const participants = [
        makeParticipant("p1", "Ana"),
        makeParticipant("p2", "Beto"),
        makeParticipant("p3", "Caio"),
      ];
      const expenses = [makeExpense("e1", "p2", 10000, ["p2", "p3"])];
      const summary = calculateEventSummary(participants, expenses);

      expect(recommendCentralParticipantId(summary.balances)).toBe("p2");
    });

    it("retorna null quando não há participantes e desempata deterministicamente quando todos estão zerados", () => {
      expect(recommendCentralParticipantId([])).toBeNull();

      const participants = [makeParticipant("p2", "Beto"), makeParticipant("p1", "Ana")];
      const summary = calculateEventSummary(participants, []);
      expect(recommendCentralParticipantId(summary.balances)).toBe("p1");
    });

    it("escolhe a pessoa central que minimiza o volume total de R$ movimentado", () => {
      const participants = [
        makeParticipant("p1", "Ana"),
        makeParticipant("p2", "Beto"),
        makeParticipant("p3", "Caio"),
        makeParticipant("p4", "Dani"),
      ];
      const expenses = [
        makeExpense("e1", "p1", 12000, ["p1", "p2", "p3", "p4"]),
        makeExpense("e2", "p2", 8000, ["p1", "p2", "p3", "p4"]),
      ];
      const base = calculateEventSummary(participants, expenses);
      const recommended = recommendCentralParticipantId(base.balances)!;

      const recommendedVolume = calculateEventSummary(participants, expenses, [], {
        mode: "centralized",
        centralParticipantId: recommended,
      }).transfers.reduce((sum, t) => sum + t.amountCents, 0);

      for (const p of participants) {
        const volume = calculateEventSummary(participants, expenses, [], {
          mode: "centralized",
          centralParticipantId: p.id,
        }).transfers.reduce((sum, t) => sum + t.amountCents, 0);
        expect(recommendedVolume).toBeLessThanOrEqual(volume);
      }
    });
  });
});
