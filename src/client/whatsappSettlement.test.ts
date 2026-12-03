import { describe, expect, it } from "vitest";
import { formatSettlementForWhatsApp } from "./whatsappSettlement";

const formatMock = (cents: number) => `R$ ${(cents / 100).toFixed(2).replace(".", ",")}`;

describe("formatSettlementForWhatsApp", () => {
  it("ordena pagadores alfabeticamente, agrupa pagamentos e inclui chave Pix entre parênteses", () => {
    const text = formatSettlementForWhatsApp(
      {
        title: "Churrasco",
        summary: {
          totalSpentCents: 40000,
          balances: [],
          transfers: [
            {
              fromId: "p3",
              fromName: "Caio",
              toId: "p1",
              toName: "Pedro",
              toPixKey: "pedro@pix",
              amountCents: 10000,
              isPaid: true,
              paidAt: "2026-11-30T15:00:00.000Z",
            },
            {
              fromId: "p2",
              fromName: "Ana",
              toId: "p1",
              toName: "Pedro",
              toPixKey: "pedro@pix",
              amountCents: 3000,
              isPaid: false,
              paidAt: null,
            },
            {
              fromId: "p2",
              fromName: "Ana",
              toId: "p4",
              toName: "Bia",
              toPixKey: "bia@pix",
              amountCents: 4000,
              isPaid: false,
              paidAt: null,
            },
          ],
        },
      },
      "https://pizza.casa199.com.br/e/abc",
      formatMock,
    );

    expect(text).toBe(
      [
        "*Fechamento — Churrasco*",
        "Total gasto: R$ 400,00",
        "",
        "*Quem paga quem:*",
        "",
        "*Ana*",
        "→ *R$ 40,00* para Bia (bia@pix)",
        "→ *R$ 30,00* para Pedro (pedro@pix)",
        "",
        "*Caio*",
        "→ *R$ 100,00* para Pedro (pedro@pix) ✅ Pago",
        "",
        "https://pizza.casa199.com.br/e/abc",
      ].join("\n"),
    );
  });

  it("omite seção de Pix quando nenhum recebedor possui chave cadastrada", () => {
    const text = formatSettlementForWhatsApp(
      {
        title: "Pizza",
        summary: {
          totalSpentCents: 5000,
          balances: [],
          transfers: [
            {
              fromId: "p2",
              fromName: "Ana",
              toId: "p1",
              toName: "Pedro",
              toPixKey: null,
              amountCents: 2500,
              isPaid: false,
              paidAt: null,
            },
          ],
        },
      },
      undefined,
      formatMock,
    );

    expect(text).toBe(
      [
        "*Fechamento — Pizza*",
        "Total gasto: R$ 50,00",
        "",
        "*Quem paga quem:*",
        "",
        "*Ana*",
        "→ *R$ 25,00* para Pedro",
      ].join("\n"),
    );
  });

  it("exibe mensagem quando não há transferências pendentes", () => {
    const text = formatSettlementForWhatsApp(
      {
        title: "Pizza",
        summary: {
          totalSpentCents: 0,
          balances: [],
          transfers: [],
        },
      },
      undefined,
      formatMock,
    );

    expect(text).toBe(
      ["*Fechamento — Pizza*", "Total gasto: R$ 0,00", "", "Nenhuma transferência pendente."].join(
        "\n",
      ),
    );
  });
});
