import { describe, expect, it } from "vitest";
import type { Expense } from "../shared/types";
import { getParticipantDeletionInfo } from "./participantDeletion";

const sampleExpenses: Expense[] = [
  {
    id: "e1",
    eventId: "evt-1",
    paidById: "p1",
    description: "Carne",
    amountCents: 10000,
    createdAt: "2026-11-30T12:00:00.000Z",
    splitAmongIds: ["p1", "p2", "p3"],
  },
  {
    id: "e2",
    eventId: "evt-1",
    paidById: "p2",
    description: "Bebida",
    amountCents: 6000,
    createdAt: "2026-11-30T12:05:00.000Z",
    splitAmongIds: ["p1", "p2"],
  },
];

describe("getParticipantDeletionInfo", () => {
  it("retorna has_expenses quando participante possui despesas no próprio nome", () => {
    expect(getParticipantDeletionInfo(sampleExpenses, "p1")).toEqual({
      kind: "has_expenses",
      paidCount: 1,
      splitOnlyCount: 1,
    });
  });

  it("retorna split_only quando participante não pagou despesas, mas entra no rateio", () => {
    expect(getParticipantDeletionInfo(sampleExpenses, "p3")).toEqual({
      kind: "split_only",
      paidCount: 0,
      splitOnlyCount: 1,
    });
  });

  it("retorna none quando participante não tem despesas nem rateios", () => {
    expect(getParticipantDeletionInfo(sampleExpenses, "p4")).toEqual({
      kind: "none",
      paidCount: 0,
      splitOnlyCount: 0,
    });
  });
});
