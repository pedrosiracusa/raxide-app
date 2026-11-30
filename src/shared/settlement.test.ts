import { describe, expect, it } from "vitest";
import { calculateEventSummary } from "./settlement";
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
});
