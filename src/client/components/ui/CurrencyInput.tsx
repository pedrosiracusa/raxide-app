import {
  useEffect,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type InputHTMLAttributes,
} from "react";

const MAX_CENTS_DIGITS = 12;

export interface CurrencyMaskState {
  committedCents: number | null;
  isFocused: boolean;
  hasEditedSinceFocus: boolean;
  draftCents: number | null;
}

export function normalizeCents(cents: number | null | undefined): number | null {
  if (cents == null || !Number.isFinite(cents)) return null;
  const rounded = Math.round(cents);
  return rounded > 0 ? rounded : null;
}

/**
 * Formata um valor inteiro em centavos para máscara monetária em reais (ex: "R$ 120,50").
 */
export function formatBRLInput(cents: number): string {
  const safeCents = Math.max(0, Math.round(cents));
  const reais = Math.floor(safeCents / 100);
  const centavos = safeCents % 100;
  const reaisFormatted = reais.toLocaleString("pt-BR");
  const centavosFormatted = String(centavos).padStart(2, "0");
  return `R$ ${reaisFormatted},${centavosFormatted}`;
}

/**
 * Extrai dígitos de uma string digitada/colada e converte para centavos (> 0) ou null.
 */
export function parseBRLDigitsToCents(raw: string): number | null {
  const digits = raw.replace(/\D/g, "").slice(0, MAX_CENTS_DIGITS);
  if (!digits) return null;
  const cents = Number.parseInt(digits, 10);
  return Number.isFinite(cents) && cents > 0 ? cents : null;
}

export function createInitialCurrencyMaskState(
  valueCents: number | null | undefined,
): CurrencyMaskState {
  const normalized = normalizeCents(valueCents);
  return {
    committedCents: normalized,
    isFocused: false,
    hasEditedSinceFocus: false,
    draftCents: normalized,
  };
}

export function syncCurrencyMaskExternalValue(
  state: CurrencyMaskState,
  externalCents: number | null | undefined,
): CurrencyMaskState {
  const normalized = normalizeCents(externalCents);
  if (state.isFocused) {
    if (state.committedCents === normalized) {
      return state;
    }
    return {
      committedCents: normalized,
      isFocused: true,
      hasEditedSinceFocus: false,
      draftCents: null,
    };
  }
  if (state.committedCents === normalized && state.draftCents === normalized) {
    return state;
  }
  return {
    committedCents: normalized,
    isFocused: false,
    hasEditedSinceFocus: false,
    draftCents: normalized,
  };
}

export function focusCurrencyMask(state: CurrencyMaskState): CurrencyMaskState {
  return {
    committedCents: state.committedCents,
    isFocused: true,
    hasEditedSinceFocus: false,
    draftCents: null,
  };
}

export function changeCurrencyMask(
  state: CurrencyMaskState,
  rawInput: string,
): {
  state: CurrencyMaskState;
  nextValueCents: number | null;
  didChangeValue: boolean;
} {
  const parsedCents = parseBRLDigitsToCents(rawInput);

  if (!state.hasEditedSinceFocus) {
    if (parsedCents === null) {
      return {
        state,
        nextValueCents: state.committedCents,
        didChangeValue: false,
      };
    }

    return {
      state: {
        committedCents: parsedCents,
        isFocused: true,
        hasEditedSinceFocus: true,
        draftCents: parsedCents,
      },
      nextValueCents: parsedCents,
      didChangeValue: parsedCents !== state.committedCents,
    };
  }

  return {
    state: {
      committedCents: parsedCents,
      isFocused: true,
      hasEditedSinceFocus: true,
      draftCents: parsedCents,
    },
    nextValueCents: parsedCents,
    didChangeValue: parsedCents !== state.draftCents,
  };
}

export function blurCurrencyMask(state: CurrencyMaskState): {
  state: CurrencyMaskState;
  restoredPreviousValue: boolean;
} {
  if (!state.isFocused) {
    return { state, restoredPreviousValue: false };
  }

  if (!state.hasEditedSinceFocus) {
    return {
      state: {
        committedCents: state.committedCents,
        isFocused: false,
        hasEditedSinceFocus: false,
        draftCents: state.committedCents,
      },
      restoredPreviousValue: state.committedCents !== null,
    };
  }

  return {
    state: {
      committedCents: state.draftCents,
      isFocused: false,
      hasEditedSinceFocus: false,
      draftCents: state.draftCents,
    },
    restoredPreviousValue: false,
  };
}

export function getCurrencyMaskDisplayValue(state: CurrencyMaskState): string {
  if (state.isFocused) {
    if (!state.hasEditedSinceFocus) {
      return "";
    }
    return state.draftCents !== null ? formatBRLInput(state.draftCents) : "";
  }
  return state.committedCents !== null ? formatBRLInput(state.committedCents) : "";
}

export interface CurrencyInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> {
  /** Valor em centavos (ex: 12050 para R$ 120,50) ou null quando vazio. */
  value: number | null;
  /** Callback disparado quando o usuário altera o valor digitado (em centavos). */
  onChange: (cents: number | null) => void;
}

const DEFAULT_INPUT_CLASSNAME =
  "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none";

/**
 * Campo monetário com máscara em Real (R$).
 * Ao focar, limpa transitoriamente o campo; se o usuário não digitar nada e sair,
 * o valor anterior é restaurado automaticamente.
 */
export function CurrencyInput({
  value,
  onChange,
  onFocus,
  onBlur,
  placeholder = "R$ 0,00",
  className = DEFAULT_INPUT_CLASSNAME,
  inputMode = "numeric",
  ...rest
}: CurrencyInputProps) {
  const [maskState, setMaskState] = useState<CurrencyMaskState>(() =>
    createInitialCurrencyMaskState(value),
  );

  useEffect(() => {
    setMaskState((prev) => syncCurrencyMaskExternalValue(prev, value));
  }, [value]);

  function handleFocus(e: FocusEvent<HTMLInputElement>) {
    setMaskState((prev) => focusCurrencyMask(prev));
    onFocus?.(e);
  }

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const result = changeCurrencyMask(maskState, e.target.value);
    setMaskState(result.state);
    if (result.didChangeValue) {
      onChange(result.nextValueCents);
    }
  }

  function handleBlur(e: FocusEvent<HTMLInputElement>) {
    setMaskState((prev) => blurCurrencyMask(prev).state);
    onBlur?.(e);
  }

  return (
    <input
      {...rest}
      type="text"
      inputMode={inputMode}
      value={getCurrencyMaskDisplayValue(maskState)}
      onFocus={handleFocus}
      onChange={handleChange}
      onBlur={handleBlur}
      placeholder={placeholder}
      className={className}
    />
  );
}
