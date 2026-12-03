import { describe, expect, it } from "vitest";
import {
  canFlagOwnPixError,
  canRegisterOwnPix,
  canToggleTransferPaid,
  canViewEventDetails,
  canViewSettlement,
  filterExpensesForTab,
  filterTransfersForTab,
  formatUserPaymentTargets,
  sortTransfersForUser,
} from "./eventPermissions";

describe("canViewEventDetails", () => {
  it("oculta os detalhes para não-admin antes de se identificar", () => {
    expect(canViewEventDetails({ isAdmin: false, hasIdentifiedParticipant: false })).toBe(false);
  });

  it("exibe os detalhes para não-admin após se identificar", () => {
    expect(canViewEventDetails({ isAdmin: false, hasIdentifiedParticipant: true })).toBe(true);
  });

  it("exibe os detalhes para admin mesmo sem identidade selecionada", () => {
    expect(canViewEventDetails({ isAdmin: true, hasIdentifiedParticipant: false })).toBe(true);
  });
});

describe("canToggleTransferPaid", () => {
  const transfer = { fromId: "p1", toId: "p2" };

  it("permite ao admin marcar/desmarcar qualquer transferência", () => {
    expect(
      canToggleTransferPaid({ isAdmin: true, selectedParticipantId: null, transfer }),
    ).toBe(true);
    expect(
      canToggleTransferPaid({ isAdmin: true, selectedParticipantId: "p3", transfer }),
    ).toBe(true);
  });

  it("permite ao usuário marcar/desmarcar quando é quem paga (fromId) ou quem recebe (toId)", () => {
    expect(
      canToggleTransferPaid({ isAdmin: false, selectedParticipantId: "p1", transfer }),
    ).toBe(true);
    expect(
      canToggleTransferPaid({ isAdmin: false, selectedParticipantId: "p2", transfer }),
    ).toBe(true);
  });

  it("bloqueia usuário não-admin não envolvido na transferência (terceiro) ou sem identificação", () => {
    expect(
      canToggleTransferPaid({ isAdmin: false, selectedParticipantId: "p3", transfer }),
    ).toBe(false);
    expect(
      canToggleTransferPaid({ isAdmin: false, selectedParticipantId: null, transfer }),
    ).toBe(false);
  });
});

describe("sortTransfersForUser", () => {
  const transfers = [
    { fromId: "p2", toId: "p3", amountCents: 1000 },
    { fromId: "p1", toId: "p2", amountCents: 2000 },
    { fromId: "p3", toId: "p1", amountCents: 3000 },
    { fromId: "p1", toId: "p3", amountCents: 1500 },
  ];

  it("coloca pagamentos do usuário primeiro, depois recebimentos e por fim terceiros", () => {
    const sorted = sortTransfersForUser(transfers, "p1");
    expect(sorted.map((t) => `${t.fromId}->${t.toId}`)).toEqual([
      "p1->p2",
      "p1->p3",
      "p3->p1",
      "p2->p3",
    ]);
  });

  it("mantém a ordem original quando não há usuário selecionado", () => {
    const sorted = sortTransfersForUser(transfers, null);
    expect(sorted).toEqual(transfers);
  });
});

describe("formatUserPaymentTargets", () => {
  const formatMock = (cents: number) => `R$ ${(cents / 100).toFixed(2).replace(".", ",")}`;

  it("exibe apenas o nome quando há um único recebedor", () => {
    const result = formatUserPaymentTargets(
      [
        { fromId: "p1", toName: "Pedro", amountCents: 26721 },
        { fromId: "p2", toName: "Ana", amountCents: 5000 },
      ],
      "p1",
      formatMock,
    );
    expect(result).toBe(" para Pedro");
  });

  it("detalha os valores por pessoa quando há múltiplos recebedores", () => {
    const result = formatUserPaymentTargets(
      [
        { fromId: "p1", toName: "Pedro", amountCents: 16721 },
        { fromId: "p1", toName: "Ana", amountCents: 5000 },
        { fromId: "p1", toName: "Caio", amountCents: 5000 },
      ],
      "p1",
      formatMock,
    );
    expect(result).toBe(" (R$ 167,21 para Pedro, R$ 50,00 para Ana e R$ 50,00 para Caio)");
  });

  it("retorna vazio quando não há pagamentos ou usuário selecionado", () => {
    expect(formatUserPaymentTargets([], "p1", formatMock)).toBe("");
    expect(
      formatUserPaymentTargets([{ fromId: "p1", toName: "Pedro", amountCents: 1000 }], null, formatMock),
    ).toBe("");
  });
});

describe("canViewSettlement", () => {
  it("oculta fechamento e resumo para não-admin enquanto evento está aberto", () => {
    expect(canViewSettlement({ isAdmin: false, status: "open" })).toBe(false);
  });

  it("exibe fechamento e resumo para não-admin após evento encerrado", () => {
    expect(canViewSettlement({ isAdmin: false, status: "closed" })).toBe(true);
  });

  it("exibe fechamento e resumo para admin a qualquer momento", () => {
    expect(canViewSettlement({ isAdmin: true, status: "open" })).toBe(true);
    expect(canViewSettlement({ isAdmin: true, status: "closed" })).toBe(true);
  });
});

describe("filterExpensesForTab", () => {
  const expenses = [
    {
      id: "e1",
      eventId: "evt-1",
      paidById: "p1",
      description: "Carne",
      amountCents: 10000,
      createdAt: "2026-11-30T12:00:00.000Z",
      splitAmongIds: ["p2"],
    },
    {
      id: "e2",
      eventId: "evt-1",
      paidById: "p2",
      description: "Cerveja",
      amountCents: 6000,
      createdAt: "2026-11-30T12:05:00.000Z",
      splitAmongIds: ["p1", "p2"],
    },
    {
      id: "e3",
      eventId: "evt-1",
      paidById: "p2",
      description: "Suco",
      amountCents: 2000,
      createdAt: "2026-11-30T12:10:00.000Z",
      splitAmongIds: ["p2", "p3"],
    },
  ];

  it("na aba 'mine' mostra apenas despesas pagas pelo participante selecionado", () => {
    const mine = filterExpensesForTab(expenses, "mine", "p1");
    expect(mine.map((e) => e.id)).toEqual(["e1"]);
  });

  it("na aba 'all' ou sem participante selecionado retorna todas as despesas", () => {
    expect(filterExpensesForTab(expenses, "all", "p1")).toHaveLength(3);
    expect(filterExpensesForTab(expenses, "mine", null)).toHaveLength(3);
  });
});

describe("filterTransfersForTab", () => {
  const transfers = [
    { fromId: "p1", toId: "p2", amountCents: 1000 },
    { fromId: "p3", toId: "p1", amountCents: 2000 },
    { fromId: "p2", toId: "p3", amountCents: 3000 },
  ];

  it("filtra corretamente 'paying', 'receiving' e 'all'", () => {
    expect(filterTransfersForTab(transfers, "paying", "p1")).toEqual([
      { fromId: "p1", toId: "p2", amountCents: 1000 },
    ]);
    expect(filterTransfersForTab(transfers, "receiving", "p1")).toEqual([
      { fromId: "p3", toId: "p1", amountCents: 2000 },
    ]);
    expect(filterTransfersForTab(transfers, "all", "p1")).toHaveLength(3);
  });

  it("retorna todas quando não há participante selecionado", () => {
    expect(filterTransfersForTab(transfers, "paying", null)).toHaveLength(3);
  });
});

describe("canRegisterOwnPix", () => {
  it("permite cadastrar quando é o participante selecionado e não há chave Pix cadastrada", () => {
    expect(
      canRegisterOwnPix({
        selectedParticipantId: "p1",
        participant: { id: "p1", pixKey: null },
      }),
    ).toBe(true);
    expect(
      canRegisterOwnPix({
        selectedParticipantId: "p1",
        participant: { id: "p1", pixKey: "   " },
      }),
    ).toBe(true);
  });

  it("bloqueia quando já existe chave Pix cadastrada ou sem participante correspondente", () => {
    expect(
      canRegisterOwnPix({
        selectedParticipantId: "p1",
        participant: { id: "p1", pixKey: "pedro@pix.com" },
      }),
    ).toBe(false);
    expect(
      canRegisterOwnPix({
        selectedParticipantId: "p2",
        participant: { id: "p1", pixKey: null },
      }),
    ).toBe(false);
    expect(
      canRegisterOwnPix({
        selectedParticipantId: null,
        participant: { id: "p1", pixKey: null },
      }),
    ).toBe(false);
  });
});

describe("canFlagOwnPixError", () => {
  it("permite sinalizar erro quando é o participante selecionado e já possui chave Pix", () => {
    expect(
      canFlagOwnPixError({
        selectedParticipantId: "p1",
        participant: { id: "p1", pixKey: "pedro@pix.com" },
      }),
    ).toBe(true);
  });

  it("bloqueia quando não há chave Pix cadastrada ou sem participante correspondente", () => {
    expect(
      canFlagOwnPixError({
        selectedParticipantId: "p1",
        participant: { id: "p1", pixKey: null },
      }),
    ).toBe(false);
    expect(
      canFlagOwnPixError({
        selectedParticipantId: "p2",
        participant: { id: "p1", pixKey: "pedro@pix.com" },
      }),
    ).toBe(false);
  });
});
