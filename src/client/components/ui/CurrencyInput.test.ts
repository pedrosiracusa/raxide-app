import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  blurCurrencyMask,
  changeCurrencyMask,
  createInitialCurrencyMaskState,
  CurrencyInput,
  focusCurrencyMask,
  formatBRLInput,
  getCurrencyMaskDisplayValue,
  parseBRLDigitsToCents,
  syncCurrencyMaskExternalValue,
} from "./CurrencyInput";

describe("formatBRLInput", () => {
  it("formata centavos no padrão monetário brasileiro com R$", () => {
    expect(formatBRLInput(0)).toBe("R$ 0,00");
    expect(formatBRLInput(5)).toBe("R$ 0,05");
    expect(formatBRLInput(50)).toBe("R$ 0,50");
    expect(formatBRLInput(12050)).toBe("R$ 120,50");
    expect(formatBRLInput(123456)).toBe("R$ 1.234,56");
    expect(formatBRLInput(1000000)).toBe("R$ 10.000,00");
  });
});

describe("parseBRLDigitsToCents", () => {
  it("extrai apenas dígitos e converte para centavos", () => {
    expect(parseBRLDigitsToCents("1")).toBe(1);
    expect(parseBRLDigitsToCents("120,50")).toBe(12050);
    expect(parseBRLDigitsToCents("R$ 1.234,56")).toBe(123456);
    expect(parseBRLDigitsToCents("abc45def")).toBe(45);
  });

  it("retorna null quando não há dígitos positivos", () => {
    expect(parseBRLDigitsToCents("")).toBeNull();
    expect(parseBRLDigitsToCents("abc")).toBeNull();
    expect(parseBRLDigitsToCents("0")).toBeNull();
    expect(parseBRLDigitsToCents("R$ 0,00")).toBeNull();
  });

  it("limita a quantidade máxima de dígitos para evitar overflow", () => {
    expect(parseBRLDigitsToCents("123456789012345")).toBe(123456789012);
  });
});

describe("máquina de estado da máscara monetária (foco, digitação e blur)", () => {
  it("exibe valor formatado inicialmente e vazio quando null ou 0", () => {
    const filled = createInitialCurrencyMaskState(12050);
    expect(getCurrencyMaskDisplayValue(filled)).toBe("R$ 120,50");

    const empty = createInitialCurrencyMaskState(null);
    expect(getCurrencyMaskDisplayValue(empty)).toBe("");

    const zero = createInitialCurrencyMaskState(0);
    expect(getCurrencyMaskDisplayValue(zero)).toBe("");
  });

  it("apaga transitoriamente ao focar e restaura o valor anterior ao sair sem digitar", () => {
    const initial = createInitialCurrencyMaskState(12050);
    expect(getCurrencyMaskDisplayValue(initial)).toBe("R$ 120,50");

    const focused = focusCurrencyMask(initial);
    expect(getCurrencyMaskDisplayValue(focused)).toBe("");
    expect(focused.committedCents).toBe(12050);

    const blurred = blurCurrencyMask(focused);
    expect(blurred.restoredPreviousValue).toBe(true);
    expect(blurred.state.committedCents).toBe(12050);
    expect(getCurrencyMaskDisplayValue(blurred.state)).toBe("R$ 120,50");
  });

  it("ignora caracteres não numéricos ou zero logo após o foco e ainda restaura o valor anterior ao sair", () => {
    const initial = createInitialCurrencyMaskState(8990);
    const focused = focusCurrencyMask(initial);

    const letterChange = changeCurrencyMask(focused, "a");
    expect(letterChange.didChangeValue).toBe(false);
    expect(getCurrencyMaskDisplayValue(letterChange.state)).toBe("");

    const zeroChange = changeCurrencyMask(letterChange.state, "0");
    expect(zeroChange.didChangeValue).toBe(false);
    expect(getCurrencyMaskDisplayValue(zeroChange.state)).toBe("");

    const blurred = blurCurrencyMask(zeroChange.state);
    expect(blurred.restoredPreviousValue).toBe(true);
    expect(getCurrencyMaskDisplayValue(blurred.state)).toBe("R$ 89,90");
  });

  it("insere o novo valor quando o usuário digita após focar e mantém no blur", () => {
    const initial = createInitialCurrencyMaskState(12050);
    const focused = focusCurrencyMask(initial);
    expect(getCurrencyMaskDisplayValue(focused)).toBe("");

    const step1 = changeCurrencyMask(focused, "5");
    expect(step1.didChangeValue).toBe(true);
    expect(step1.nextValueCents).toBe(5);
    expect(getCurrencyMaskDisplayValue(step1.state)).toBe("R$ 0,05");

    const step2 = changeCurrencyMask(step1.state, "R$ 0,050");
    expect(step2.didChangeValue).toBe(true);
    expect(step2.nextValueCents).toBe(50);
    expect(getCurrencyMaskDisplayValue(step2.state)).toBe("R$ 0,50");

    const step3 = changeCurrencyMask(step2.state, "R$ 0,500");
    expect(step3.didChangeValue).toBe(true);
    expect(step3.nextValueCents).toBe(500);
    expect(getCurrencyMaskDisplayValue(step3.state)).toBe("R$ 5,00");

    const blurred = blurCurrencyMask(step3.state);
    expect(blurred.restoredPreviousValue).toBe(false);
    expect(blurred.state.committedCents).toBe(500);
    expect(getCurrencyMaskDisplayValue(blurred.state)).toBe("R$ 5,00");
  });

  it("mantém o campo vazio no blur se o usuário digitou e depois apagou tudo", () => {
    const initial = createInitialCurrencyMaskState(12050);
    const focused = focusCurrencyMask(initial);

    const typed = changeCurrencyMask(focused, "5");
    expect(typed.nextValueCents).toBe(5);

    const cleared = changeCurrencyMask(typed.state, "R$ 0,0");
    expect(cleared.didChangeValue).toBe(true);
    expect(cleared.nextValueCents).toBeNull();
    expect(getCurrencyMaskDisplayValue(cleared.state)).toBe("");

    const blurred = blurCurrencyMask(cleared.state);
    expect(blurred.restoredPreviousValue).toBe(false);
    expect(blurred.state.committedCents).toBeNull();
    expect(getCurrencyMaskDisplayValue(blurred.state)).toBe("");
  });

  it("sincroniza valor externo quando fora de foco", () => {
    const initial = createInitialCurrencyMaskState(null);
    const updated = syncCurrencyMaskExternalValue(initial, 4550);
    expect(getCurrencyMaskDisplayValue(updated)).toBe("R$ 45,50");

    const reset = syncCurrencyMaskExternalValue(updated, null);
    expect(getCurrencyMaskDisplayValue(reset)).toBe("");
  });
});

describe("CurrencyInput componente", () => {
  it("renderiza input com valor formatado em R$ e atributos esperados", () => {
    const html = renderToStaticMarkup(
      createElement(CurrencyInput, {
        value: 12050,
        onChange: () => {},
        placeholder: "Ex: R$ 120,50",
        required: true,
      }),
    );

    expect(html).toContain('type="text"');
    expect(html).toContain('inputMode="numeric"');
    expect(html).toContain('value="R$ 120,50"');
    expect(html).toContain('placeholder="Ex: R$ 120,50"');
    expect(html).toContain("required");
  });
});
