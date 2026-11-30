import { describe, expect, it } from "vitest";
import type { Participant } from "../shared/types";
import { resolveDefaultPaidById } from "./expenseFormDefaults";

const participants: Participant[] = [
  { id: "p1", eventId: "evt-1", name: "Admin", pixKey: null },
  { id: "p2", eventId: "evt-1", name: "Bia", pixKey: null },
  { id: "p3", eventId: "evt-1", name: "Caio", pixKey: null },
];

describe("resolveDefaultPaidById", () => {
  it("preserva a seleção manual do admin mesmo quando ele também tem identidade selecionada", () => {
    const result = resolveDefaultPaidById({
      prevPaidById: "p2",
      isAdmin: true,
      selectedParticipantId: "p1",
      participants,
    });
    expect(result).toBe("p2");
  });

  it("usa a identidade selecionada como padrão inicial quando não há pagador escolhido", () => {
    const result = resolveDefaultPaidById({
      prevPaidById: "",
      isAdmin: true,
      selectedParticipantId: "p1",
      participants,
    });
    expect(result).toBe("p1");
  });

  it("faz fallback para o primeiro participante quando admin não tem identidade nem pagador prévio", () => {
    const result = resolveDefaultPaidById({
      prevPaidById: "",
      isAdmin: true,
      selectedParticipantId: null,
      participants,
    });
    expect(result).toBe("p1");
  });

  it("redefine o padrão se o pagador selecionado anteriormente foi removido do evento", () => {
    const result = resolveDefaultPaidById({
      prevPaidById: "p-removed",
      isAdmin: true,
      selectedParticipantId: "p1",
      participants,
    });
    expect(result).toBe("p1");
  });

  it("força a identidade selecionada quando não é admin", () => {
    const result = resolveDefaultPaidById({
      prevPaidById: "p2",
      isAdmin: false,
      selectedParticipantId: "p3",
      participants,
    });
    expect(result).toBe("p3");
  });
});
