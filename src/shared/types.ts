export type EventStatus = "open" | "closed";
export type SettlementMode = "minimized" | "centralized";

export interface Participant {
  id: string;
  eventId: string;
  name: string;
  pixKey: string | null;
  pixKeyError?: boolean;
}

export interface Expense {
  id: string;
  eventId: string;
  paidById: string;
  description: string;
  amountCents: number;
  createdAt: string;
  splitAmongIds: string[];
}

export interface SettlementPaymentRecord {
  id: string;
  eventId: string;
  fromId: string;
  toId: string;
  amountCents: number;
  paidAt: string;
}

export interface ParticipantBalance {
  participantId: string;
  name: string;
  pixKey: string | null;
  pixKeyError?: boolean;
  totalPaidCents: number;
  totalOwedCents: number;
  netCents: number;
}

export interface Transfer {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  toPixKey: string | null;
  toPixKeyError?: boolean;
  amountCents: number;
  isPaid: boolean;
  paidAt: string | null;
}

export interface EventSummary {
  totalSpentCents: number;
  balances: ParticipantBalance[];
  transfers: Transfer[];
}

export interface EventDetail {
  id: string;
  title: string;
  description: string | null;
  status: EventStatus;
  settlementMode?: SettlementMode;
  centralParticipantId?: string | null;
  createdAt: string;
  participants: Participant[];
  expenses: Expense[];
  summary: EventSummary;
}

export interface AdminEventListItem {
  id: string;
  title: string;
  description: string | null;
  status: EventStatus;
  createdAt: string;
  participantCount: number;
  expenseCount: number;
  totalSpentCents: number;
}
