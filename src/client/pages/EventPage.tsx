import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  Settings,
  Trash2,
  UserCheck,
  UserPlus,
} from "lucide-react";
import type { EventDetail, Expense, Transfer } from "../../shared/types";
import { api } from "../api";
import {
  canToggleTransferPaid,
  canViewEventDetails,
  formatUserPaymentTargets,
  sortTransfersForUser,
} from "../eventPermissions";
import { resolveDefaultPaidById } from "../expenseFormDefaults";
import { formatCents, formatCentsForInput, parseAmountToCents } from "../format";
import { getParticipantDeletionInfo } from "../participantDeletion";

function storageKey(eventId: string) {
  return `raxide:event:${eventId}:participantId`;
}

export function EventPage() {
  const { eventId = "" } = useParams();
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const [selectedParticipantId, setSelectedParticipantId] = useState<string | null>(() => {
    return eventId ? localStorage.getItem(storageKey(eventId)) : null;
  });
  const [choosingIdentity, setChoosingIdentity] = useState(false);

  // Formulário de despesa (novo ou edição)
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [paidById, setPaidById] = useState("");
  const [splitAmongIds, setSplitAmongIds] = useState<string[]>([]);
  const [savingExpense, setSavingExpense] = useState(false);

  // Gestão rápida de participantes (apenas Admin)
  const [showAdminParticipants, setShowAdminParticipants] = useState(false);
  const [newParticipantName, setNewParticipantName] = useState("");
  const [newParticipantPix, setNewParticipantPix] = useState("");
  const [pendingDeleteParticipant, setPendingDeleteParticipant] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [deletingParticipant, setDeletingParticipant] = useState(false);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!eventId) return;
    setLoading(true);
    setError(null);
    try {
      const [evRes, meRes] = await Promise.all([api.getEvent(eventId), api.getMe()]);
      setEvent(evRes.event);
      setIsAdmin(meRes.authenticated);

      const savedId = localStorage.getItem(storageKey(eventId));
      const exists = savedId && evRes.event.participants.some((p) => p.id === savedId);
      if (exists) {
        setSelectedParticipantId(savedId);
      } else {
        localStorage.removeItem(storageKey(eventId));
        setSelectedParticipantId(null);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Sincroniza defaults do formulário quando evento ou identidade mudam
  useEffect(() => {
    if (!event || editingExpenseId) return;
    setSplitAmongIds(event.participants.map((p) => p.id));
    setPaidById((prev) =>
      resolveDefaultPaidById({
        prevPaidById: prev,
        isAdmin,
        selectedParticipantId,
        participants: event.participants,
      }),
    );
  }, [event, selectedParticipantId, isAdmin, editingExpenseId]);

  const participantMap = useMemo(() => {
    return new Map((event?.participants ?? []).map((p) => [p.id, p]));
  }, [event]);

  const currentParticipant = selectedParticipantId
    ? participantMap.get(selectedParticipantId) ?? null
    : null;

  const currentBalance = useMemo(() => {
    if (!event || !selectedParticipantId) return null;
    return event.summary.balances.find((b) => b.participantId === selectedParticipantId) ?? null;
  }, [event, selectedParticipantId]);

  function selectIdentity(pid: string) {
    localStorage.setItem(storageKey(eventId), pid);
    setSelectedParticipantId(pid);
    setChoosingIdentity(false);
    if (!editingExpenseId) {
      setPaidById(pid);
    }
  }

  function startEditExpense(expense: Expense) {
    setEditingExpenseId(expense.id);
    setDescription(expense.description);
    setAmountInput(formatCentsForInput(expense.amountCents));
    setPaidById(expense.paidById);
    setSplitAmongIds(expense.splitAmongIds);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEditExpense() {
    setEditingExpenseId(null);
    setDescription("");
    setAmountInput("");
    if (event) {
      setSplitAmongIds(event.participants.map((p) => p.id));
      setPaidById(selectedParticipantId || event.participants[0]?.id || "");
    }
  }

  function toggleSplitParticipant(pid: string) {
    setSplitAmongIds((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid],
    );
  }

  async function handleSaveExpense(e: React.FormEvent) {
    e.preventDefault();
    if (!event) return;
    setError(null);

    const amountCents = parseAmountToCents(amountInput);
    if (!description.trim() || !amountCents) {
      setError("Informe uma descrição e um valor válido maior que zero.");
      return;
    }
    if (splitAmongIds.length === 0) {
      setError("Selecione pelo menos uma pessoa no rateio.");
      return;
    }

    const effectivePaidBy = isAdmin ? paidById : selectedParticipantId || paidById;
    if (!effectivePaidBy) {
      setError("Selecione quem pagou a despesa.");
      return;
    }

    setSavingExpense(true);
    try {
      const res = editingExpenseId
        ? await api.updateExpense(
            event.id,
            editingExpenseId,
            {
              description: description.trim(),
              amountCents,
              paidById: isAdmin ? effectivePaidBy : undefined,
              splitAmongIds,
            },
            isAdmin ? null : selectedParticipantId,
          )
        : await api.createExpense(
            event.id,
            {
              description: description.trim(),
              amountCents,
              paidById: effectivePaidBy,
              splitAmongIds,
            },
            isAdmin ? null : selectedParticipantId,
          );

      setEvent(res.event);
      cancelEditExpense();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingExpense(false);
    }
  }

  async function handleDeleteExpense(expense: Expense) {
    if (!event) return;
    if (!window.confirm(`Apagar a despesa "${expense.description}"?`)) return;
    setError(null);
    try {
      const res = await api.deleteExpense(
        event.id,
        expense.id,
        isAdmin ? null : selectedParticipantId,
      );
      setEvent(res.event);
      if (editingExpenseId === expense.id) {
        cancelEditExpense();
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleToggleTransferPaid(transfer: Transfer) {
    if (!event) return;
    setError(null);
    try {
      const payload = {
        fromId: transfer.fromId,
        toId: transfer.toId,
        amountCents: transfer.amountCents,
      };
      const actorId = isAdmin ? null : selectedParticipantId;
      const res = transfer.isPaid
        ? await api.unmarkTransferPaid(event.id, payload, actorId)
        : await api.markTransferPaid(event.id, payload, actorId);
      setEvent(res.event);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleToggleEventStatus() {
    if (!event || !isAdmin) return;
    const nextStatus = event.status === "open" ? "closed" : "open";
    try {
      await api.updateEventStatus(event.id, nextStatus);
      setEvent({ ...event, status: nextStatus });
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleAddParticipant(e: React.FormEvent) {
    e.preventDefault();
    if (!event || !newParticipantName.trim()) return;
    setError(null);
    try {
      await api.addParticipant(event.id, newParticipantName.trim(), newParticipantPix.trim() || null);
      setNewParticipantName("");
      setNewParticipantPix("");
      await loadData();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleUpdatePix(pid: string, currentPix: string | null) {
    if (!event) return;
    const next = window.prompt("Nova chave Pix (deixe vazio para remover):", currentPix ?? "");
    if (next === null) return;
    try {
      await api.updateParticipant(event.id, pid, { pixKey: next.trim() || null });
      await loadData();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function handleDeleteParticipant(pid: string, name: string) {
    if (!event) return;
    setPendingDeleteParticipant({ id: pid, name });
  }

  async function confirmDeleteParticipant() {
    if (!event || !pendingDeleteParticipant) return;
    setError(null);
    setDeletingParticipant(true);
    try {
      await api.deleteParticipant(event.id, pendingDeleteParticipant.id);
      if (selectedParticipantId === pendingDeleteParticipant.id) {
        localStorage.removeItem(storageKey(event.id));
        setSelectedParticipantId(null);
      }
      setPendingDeleteParticipant(null);
      await loadData();
    } catch (err) {
      setError((err as Error).message);
      setPendingDeleteParticipant(null);
    } finally {
      setDeletingParticipant(false);
    }
  }

  async function copyText(text: string, key: string) {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 2000);
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Carregando evento...
      </div>
    );
  }

  if (!event) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-4 text-center">
        <h1 className="text-xl font-bold text-slate-900">Evento não encontrado</h1>
        <p className="text-sm text-slate-600">{error || "Verifique se o link está correto."}</p>
        <Link to="/" className="text-sm font-medium text-emerald-700 hover:underline">
          Ir para o início
        </Link>
      </div>
    );
  }

  const canModifyExpenses = isAdmin || (event.status === "open" && Boolean(currentParticipant));

  const canViewDetails = canViewEventDetails({
    isAdmin,
    hasIdentifiedParticipant: Boolean(currentParticipant),
  });

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 pb-16">
      <div className="mx-auto max-w-2xl space-y-6">
        {/* Cabeçalho */}
        <header className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold text-slate-900">{event.title}</h1>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    event.status === "open"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {event.status === "open" ? "Aberto" : "Encerrado"}
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-500">
                {canViewDetails ? (
                  <>
                    {event.participants.length} pessoas · Total gasto:{" "}
                    <strong className="text-slate-800">
                      {formatCents(event.summary.totalSpentCents)}
                    </strong>
                  </>
                ) : (
                  "Identifique-se abaixo para visualizar os gastos e o fechamento do evento."
                )}
              </p>
            </div>

            {isAdmin && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleEventStatus}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {event.status === "open" ? (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      Encerrar
                    </>
                  ) : (
                    <>
                      <LockOpen className="h-3.5 w-3.5" />
                      Reabrir
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAdminParticipants((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Participantes
                </button>
                <Link
                  to="/admin"
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Admin
                </Link>
              </div>
            )}
          </div>

          {/* Barra de identidade */}
          <div className="mt-4 border-t border-slate-100 pt-4">
            {currentParticipant && !choosingIdentity ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="inline-flex items-center gap-1.5 text-slate-700">
                  <UserCheck className="h-4 w-4 text-emerald-600" />
                  Você está como: <strong className="text-slate-900">{currentParticipant.name}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setChoosingIdentity(true)}
                  className="text-xs font-medium text-emerald-700 hover:underline"
                >
                  Trocar de pessoa
                </button>
              </div>
            ) : (
              <div>
                <p className="text-sm font-medium text-slate-800">Quem é você neste evento?</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Seu nome fica salvo neste navegador para você cadastrar seus gastos.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {event.participants.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => selectIdentity(p.id)}
                      className={`rounded-xl border px-3.5 py-2 text-sm font-medium transition ${
                        selectedParticipantId === p.id
                          ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-400 hover:bg-white"
                      }`}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
                {choosingIdentity && (
                  <button
                    type="button"
                    onClick={() => setChoosingIdentity(false)}
                    className="mt-2 text-xs text-slate-500 hover:underline"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            )}
          </div>
        </header>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {/* Painel rápido de participantes para o Admin */}
        {isAdmin && showAdminParticipants && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Gerenciar Participantes e Pix</h2>
            <form onSubmit={handleAddParticipant} className="flex flex-wrap gap-2">
              <input
                type="text"
                value={newParticipantName}
                onChange={(e) => setNewParticipantName(e.target.value)}
                placeholder="Nome"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                required
              />
              <input
                type="text"
                value={newParticipantPix}
                onChange={(e) => setNewParticipantPix(e.target.value)}
                placeholder="Chave Pix (opcional)"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-emerald-700"
              >
                <UserPlus className="h-4 w-4" />
                Adicionar
              </button>
            </form>

            <ul className="divide-y divide-slate-100 text-sm">
              {event.participants.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                  <div>
                    <span className="font-medium text-slate-900">{p.name}</span>
                    <span className="ml-2 text-xs text-slate-500">
                      {p.pixKey ? `Pix: ${p.pixKey}` : "Sem Pix"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleUpdatePix(p.id, p.pixKey)}
                      className="text-xs font-medium text-emerald-700 hover:underline"
                    >
                      Editar Pix
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteParticipant(p.id, p.name)}
                      className="text-xs text-rose-600 hover:underline"
                    >
                      Remover
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Conteúdo do evento (visível apenas após identificação, ou para admin) */}
        {canViewDetails && (
          <>
        {/* Destaque do saldo individual */}
        {currentBalance && (
          <div
            className={`rounded-2xl border p-4 text-sm ${
              currentBalance.netCents > 0
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : currentBalance.netCents < 0
                  ? "border-amber-200 bg-amber-50 text-amber-900"
                  : "border-slate-200 bg-white text-slate-700"
            }`}
          >
            {currentBalance.netCents > 0 ? (
              <p>
                Você pagou <strong>{formatCents(currentBalance.totalPaidCents)}</strong> e sua parte foi{" "}
                <strong>{formatCents(currentBalance.totalOwedCents)}</strong>. Você{" "}
                <strong>recebe {formatCents(currentBalance.netCents)}</strong>.
              </p>
            ) : currentBalance.netCents < 0 ? (
              <p>
                Você pagou <strong>{formatCents(currentBalance.totalPaidCents)}</strong> e sua parte foi{" "}
                <strong>{formatCents(currentBalance.totalOwedCents)}</strong>. Você{" "}
                <strong>paga {formatCents(-currentBalance.netCents)}</strong>
                {formatUserPaymentTargets(event.summary.transfers, selectedParticipantId, formatCents)}.
              </p>
            ) : (
              <p>Você está empatado (saldo R$ 0,00).</p>
            )}
          </div>
        )}

        {/* Formulário de despesa */}
        {canModifyExpenses ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-semibold text-slate-900">
              {editingExpenseId ? "Editar despesa" : "Lançar despesa"}
            </h2>
            <form onSubmit={handleSaveExpense} className="mt-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600">O que foi?</label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Ex: Picanha, Cerveja, Gelo"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">Valor (R$)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="Ex: 120,50"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                    required
                  />
                </div>
              </div>

              {isAdmin && (
                <div>
                  <label className="block text-xs font-medium text-slate-600">Quem pagou?</label>
                  <select
                    value={paidById}
                    onChange={(e) => setPaidById(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  >
                    {event.participants.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-slate-600">
                    Quem entra nesse racha? ({splitAmongIds.length}/{event.participants.length})
                  </label>
                  <div className="flex gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setSplitAmongIds(event.participants.map((p) => p.id))}
                      className="text-emerald-700 hover:underline"
                    >
                      Todos
                    </button>
                    <button
                      type="button"
                      onClick={() => setSplitAmongIds([])}
                      className="text-slate-500 hover:underline"
                    >
                      Limpar
                    </button>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {event.participants.map((p) => {
                    const checked = splitAmongIds.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => toggleSplitParticipant(p.id)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                          checked
                            ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 bg-slate-50 text-slate-400 line-through"
                        }`}
                      >
                        {p.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={savingExpense}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  {savingExpense
                    ? "Salvando..."
                    : editingExpenseId
                      ? "Salvar alterações"
                      : "Adicionar gasto"}
                </button>
                {editingExpenseId && (
                  <button
                    type="button"
                    onClick={cancelEditExpense}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </form>
          </section>
        ) : (
          event.status === "closed" && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
              Este evento foi encerrado pelo administrador e não aceita mais novos gastos.
            </div>
          )
        )}

        {/* Fechamento / Transferências */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">Fechamento (quem paga quem)</h2>
          {event.summary.transfers.length === 0 ? (
            <p className="text-sm text-slate-500">Nenhuma transferência pendente no momento.</p>
          ) : (
            <div className="space-y-2.5">
              {sortTransfersForUser(event.summary.transfers, selectedParticipantId).map((t) => {
                const key = `${t.fromId}-${t.toId}-${t.amountCents}`;
                const isUserPaying = Boolean(selectedParticipantId) && t.fromId === selectedParticipantId;
                const isUserReceiving =
                  Boolean(selectedParticipantId) && t.toId === selectedParticipantId;
                return (
                  <div
                    key={key}
                    className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center ${
                      t.isPaid
                        ? "border-emerald-200 bg-emerald-50/60"
                        : isUserPaying
                          ? "border-2 border-amber-400 bg-amber-50/60 shadow-2xs"
                          : isUserReceiving
                            ? "border-2 border-sky-400 bg-sky-50/60 shadow-2xs"
                            : "border-slate-200 bg-slate-50"
                    }`}
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 text-sm">
                        <strong className={t.isPaid ? "text-slate-500 line-through" : "text-slate-900"}>
                          {t.fromName}
                        </strong>
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                        <strong className={t.isPaid ? "text-slate-500 line-through" : "text-slate-900"}>
                          {t.toName}
                        </strong>
                        <span
                          className={`ml-1 font-bold ${
                            t.isPaid ? "text-emerald-700 line-through" : "text-emerald-700"
                          }`}
                        >
                          {formatCents(t.amountCents)}
                        </span>
                      </div>
                      {t.toPixKey && (
                        <div className="mt-1 flex items-center gap-2 text-xs text-slate-600">
                          <span>Pix: {t.toPixKey}</span>
                          <button
                            type="button"
                            onClick={() => copyText(t.toPixKey!, key)}
                            className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-xs font-medium text-slate-700 shadow-2xs ring-1 ring-slate-200 hover:bg-slate-100"
                          >
                            {copiedKey === key ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-600" />
                                Copiado
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                Copiar Pix
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>

                    {canToggleTransferPaid({ isAdmin, selectedParticipantId, transfer: t }) ? (
                      <button
                        type="button"
                        onClick={() => handleToggleTransferPaid(t)}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                          t.isPaid
                            ? "bg-emerald-600 text-white hover:bg-emerald-700"
                            : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t.isPaid ? "Pago" : "Marcar como pago"}
                      </button>
                    ) : t.isPaid ? (
                      <span className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-100 px-3 py-1.5 text-xs font-medium text-emerald-800">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Pago
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-slate-400">Pendente</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Lista de despesas */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Despesas ({event.expenses.length})
          </h2>
          {event.expenses.length === 0 ? (
            <p className="text-sm text-slate-500">Nenhuma despesa lançada ainda.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {event.expenses.map((expense) => {
                const payer = participantMap.get(expense.paidById);
                const isAll = expense.splitAmongIds.length === event.participants.length;
                const splitNames = expense.splitAmongIds
                  .map((id) => participantMap.get(id)?.name)
                  .filter(Boolean)
                  .join(", ");
                const canEditThis =
                  isAdmin || (event.status === "open" && selectedParticipantId === expense.paidById);

                return (
                  <div key={expense.id} className="flex items-start justify-between gap-3 py-3">
                    <div>
                      <p className="font-medium text-slate-900">{expense.description}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Pago por <strong className="text-slate-700">{payer?.name ?? "?"}</strong> ·{" "}
                        {isAll
                          ? `Dividido entre todos (${expense.splitAmongIds.length})`
                          : `Dividido entre ${expense.splitAmongIds.length}: ${splitNames}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">
                        {formatCents(expense.amountCents)}
                      </span>
                      {canEditThis && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditExpense(expense)}
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            title="Editar"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(expense)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Apagar"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Tabela de saldos */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Resumo por pessoa</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2 font-medium">Pessoa</th>
                  <th className="py-2 text-right font-medium">Pagou</th>
                  <th className="py-2 text-right font-medium">Parte</th>
                  <th className="py-2 text-right font-medium">Saldo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {event.summary.balances.map((b) => (
                  <tr key={b.participantId}>
                    <td className="py-2 font-medium text-slate-900">{b.name}</td>
                    <td className="py-2 text-right text-slate-600">
                      {formatCents(b.totalPaidCents)}
                    </td>
                    <td className="py-2 text-right text-slate-600">
                      {formatCents(b.totalOwedCents)}
                    </td>
                    <td
                      className={`py-2 text-right font-semibold ${
                        b.netCents > 0
                          ? "text-emerald-700"
                          : b.netCents < 0
                            ? "text-rose-600"
                            : "text-slate-500"
                      }`}
                    >
                      {b.netCents > 0 ? `+${formatCents(b.netCents)}` : formatCents(b.netCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
          </>
        )}
      </div>

      {pendingDeleteParticipant && (() => {
        const deletionInfo = getParticipantDeletionInfo(
          event.expenses,
          pendingDeleteParticipant.id,
        );
        const isWarning = deletionInfo.kind === "has_expenses";
        const isSplitOnly = deletionInfo.kind === "split_only";

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-participant-title"
          >
            <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
              <div className="flex items-start gap-3">
                {isWarning && (
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                    <AlertTriangle className="h-5 w-5" />
                  </div>
                )}
                <div className="flex-1">
                  <h3
                    id="delete-participant-title"
                    className="text-base font-semibold text-slate-900"
                  >
                    Remover &ldquo;{pendingDeleteParticipant.name}&rdquo; do evento?
                  </h3>

                  {isWarning ? (
                    <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                      <p className="font-medium">
                        Atenção: esta pessoa possui {deletionInfo.paidCount} despesa(s) lançada(s)
                        no próprio nome
                        {deletionInfo.splitOnlyCount > 0
                          ? ` e participa do rateio de ${deletionInfo.splitOnlyCount} outra(s) despesa(s)`
                          : ""}
                        .
                      </p>
                      <p className="mt-1 text-xs text-amber-800">
                        Ao confirmar, todas as despesas pagas por &ldquo;
                        {pendingDeleteParticipant.name}&rdquo; serão apagadas e o rateio do evento
                        será recalculado.
                      </p>
                    </div>
                  ) : isSplitOnly ? (
                    <p className="mt-2 text-sm text-slate-600">
                      &ldquo;{pendingDeleteParticipant.name}&rdquo; participa do rateio de{" "}
                      <strong>{deletionInfo.splitOnlyCount}</strong> despesa(s). Deseja confirmar a
                      remoção? O valor dessas despesas será redistribuído entre os demais
                      participantes.
                    </p>
                  ) : (
                    <p className="mt-2 text-sm text-slate-600">
                      Essa pessoa não possui despesas nem rateios vinculados. Deseja remover do
                      evento?
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={deletingParticipant}
                  onClick={() => setPendingDeleteParticipant(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deletingParticipant}
                  onClick={() => void confirmDeleteParticipant()}
                  className={`rounded-xl px-4 py-2 text-sm font-medium text-white disabled:opacity-50 ${
                    isWarning
                      ? "bg-rose-600 hover:bg-rose-700"
                      : "bg-slate-900 hover:bg-slate-800"
                  }`}
                >
                  {deletingParticipant
                    ? "Removendo..."
                    : isWarning
                      ? "Remover mesmo assim"
                      : "Confirmar remoção"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
