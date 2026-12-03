import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  Share2,
  Trash2,
  UserCog,
  UserPlus,
} from "lucide-react";
import type { EventDetail, Expense, SettlementMode, Transfer } from "../../shared/types";
import { recommendCentralParticipantId } from "../../shared/settlement";
import { api } from "../api";
import { CopyWhatsAppButton } from "../components/CopyWhatsAppButton";
import { CurrencyInput } from "../components/ui/CurrencyInput";
import { Dialog } from "../components/ui/Dialog";
import { OverlayScreen } from "../components/ui/OverlayScreen";
import {
  canFlagOwnPixError,
  canRegisterOwnPix,
  canToggleTransferPaid,
  canViewEventDetails,
  canViewSettlement,
  type ExpenseTab,
  filterExpensesForTab,
  filterTransfersForTab,
  formatUserPaymentTargets,
  type SettlementTab,
  sortTransfersForUser,
} from "../eventPermissions";
import { resolveDefaultPaidById } from "../expenseFormDefaults";
import { formatCents } from "../format";
import { getParticipantDeletionInfo } from "../participantDeletion";
import {
  createClientKey,
  createDraftFromParticipants,
  diffParticipantDraft,
  type DraftParticipantItem,
  validateNewDraftParticipant,
  validateParticipantDraft,
} from "../participantDraft";
import { eventParticipantStorageKey, recordSavedEventId } from "../savedEvents";

const storageKey = eventParticipantStorageKey;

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

  // Autocadastro de convidado quando não está na lista
  const [selfJoinOpen, setSelfJoinOpen] = useState(false);
  const [selfJoinName, setSelfJoinName] = useState("");
  const [selfJoinPix, setSelfJoinPix] = useState("");
  const [selfJoinError, setSelfJoinError] = useState<string | null>(null);
  const [joiningEvent, setJoiningEvent] = useState(false);

  // Formulário de despesa (dialog novo ou edição)
  const [expenseDialogOpen, setExpenseDialogOpen] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [amountCents, setAmountCents] = useState<number | null>(null);
  const [paidById, setPaidById] = useState("");
  const [splitAmongIds, setSplitAmongIds] = useState<string[]>([]);
  const [savingExpense, setSavingExpense] = useState(false);
  const [expenseError, setExpenseError] = useState<string | null>(null);

  // Gestão rápida de participantes (apenas Admin)
  const [showAdminParticipants, setShowAdminParticipants] = useState(false);
  const [draftParticipants, setDraftParticipants] = useState<DraftParticipantItem[]>([]);
  const [newParticipantName, setNewParticipantName] = useState("");
  const [newParticipantPix, setNewParticipantPix] = useState("");
  const [participantError, setParticipantError] = useState<string | null>(null);
  const [savingParticipants, setSavingParticipants] = useState(false);
  const [pendingDeleteParticipant, setPendingDeleteParticipant] = useState<{
    clientKey: string;
    id?: string;
    name: string;
  } | null>(null);
  const [pendingDeleteExpense, setPendingDeleteExpense] = useState<Expense | null>(null);
  const [deletingExpense, setDeletingExpense] = useState(false);
  const [editEventDialogOpen, setEditEventDialogOpen] = useState(false);
  const [editEventTitle, setEditEventTitle] = useState("");
  const [editEventDescription, setEditEventDescription] = useState("");
  const [savingEventDetails, setSavingEventDetails] = useState(false);
  const [editEventError, setEditEventError] = useState<string | null>(null);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [expenseTab, setExpenseTab] = useState<ExpenseTab>("mine");
  const [settlementTab, setSettlementTab] = useState<SettlementTab>("paying");
  const [registerPixOpen, setRegisterPixOpen] = useState(false);
  const [registerPixValue, setRegisterPixValue] = useState("");
  const [savingOwnPix, setSavingOwnPix] = useState(false);
  const [registerPixError, setRegisterPixError] = useState<string | null>(null);
  const [editPixDialogOpen, setEditPixDialogOpen] = useState(false);
  const [editPixValue, setEditPixValue] = useState("");
  const [editPixError, setEditPixError] = useState<string | null>(null);
  const [togglingPixError, setTogglingPixError] = useState(false);
  const [savingSettlementMode, setSavingSettlementMode] = useState(false);
  const [pendingSettlementChange, setPendingSettlementChange] = useState<{
    mode: SettlementMode;
    centralParticipantId: string | null;
  } | null>(null);
  const [confirmStatusDialogOpen, setConfirmStatusDialogOpen] = useState(false);
  const [togglingEventStatus, setTogglingEventStatus] = useState(false);
  const [personSummaryDialogOpen, setPersonSummaryDialogOpen] = useState(false);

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
        recordSavedEventId(localStorage, eventId);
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

  useEffect(() => {
    if (!event) return;
    const prevTitle = document.title;
    document.title = `Raxide - ${event.title}`;
    return () => {
      document.title = prevTitle;
    };
  }, [event]);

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
    recordSavedEventId(localStorage, eventId);
    setSelectedParticipantId(pid);
    setChoosingIdentity(false);
    setSelfJoinOpen(false);
    setSelfJoinError(null);
    if (!editingExpenseId) {
      setPaidById(pid);
    }
  }

  async function handleSelfJoin(e: FormEvent) {
    e.preventDefault();
    if (!eventId) return;
    const trimmedName = selfJoinName.trim();
    if (!trimmedName) {
      setSelfJoinError("Informe seu nome para entrar no evento.");
      return;
    }

    setJoiningEvent(true);
    setSelfJoinError(null);
    try {
      const res = await api.joinEvent(eventId, trimmedName, selfJoinPix.trim() || null);
      selectIdentity(res.participant.id);
      setSelfJoinName("");
      setSelfJoinPix("");
      await loadData();
      setEditPixDialogOpen(false);
    } catch (err) {
      setSelfJoinError((err as Error).message);
    } finally {
      setJoiningEvent(false);
    }
  }

  function renderSelfJoinSection() {
    if (!event || event.status !== "open") return null;

    if (!selfJoinOpen) {
      return (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => {
              setSelfJoinOpen(true);
              setSelfJoinError(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-emerald-400 bg-emerald-50/70 px-3.5 py-2 text-sm font-medium text-emerald-800 transition hover:border-emerald-500 hover:bg-emerald-50"
          >
            <UserPlus className="h-4 w-4" />
            Não estou na lista
          </button>
        </div>
      );
    }

    return (
      <form
        onSubmit={handleSelfJoin}
        className="mt-3 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3"
      >
        <p className="text-xs text-slate-600">
          Confira se seu nome já não está na lista acima com outro apelido antes de cadastrar.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            type="text"
            value={selfJoinName}
            onChange={(e) => setSelfJoinName(e.target.value)}
            placeholder="Seu nome *"
            disabled={joiningEvent}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
          />
          <input
            type="text"
            value={selfJoinPix}
            onChange={(e) => setSelfJoinPix(e.target.value)}
            placeholder="Chave Pix (opcional)"
            disabled={joiningEvent}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
          />
        </div>
        {selfJoinError && <p className="text-xs font-medium text-rose-600">{selfJoinError}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={joiningEvent}
            onClick={() => {
              setSelfJoinOpen(false);
              setSelfJoinError(null);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={joiningEvent}
            className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {joiningEvent ? "Entrando..." : "Entrar no evento"}
          </button>
        </div>
      </form>
    );
  }

  function openNewExpenseDialog() {
    setEditingExpenseId(null);
    setDescription("");
    setAmountCents(null);
    setExpenseError(null);
    if (event) {
      setSplitAmongIds(event.participants.map((p) => p.id));
      setPaidById(
        resolveDefaultPaidById({
          prevPaidById: "",
          isAdmin,
          selectedParticipantId,
          participants: event.participants,
        }),
      );
    }
    setExpenseDialogOpen(true);
  }

  function startEditExpense(expense: Expense) {
    setEditingExpenseId(expense.id);
    setDescription(expense.description);
    setAmountCents(expense.amountCents);
    setPaidById(expense.paidById);
    setSplitAmongIds(expense.splitAmongIds);
    setExpenseError(null);
    setExpenseDialogOpen(true);
  }

  function cancelEditExpense() {
    setExpenseDialogOpen(false);
    setEditingExpenseId(null);
    setDescription("");
    setAmountCents(null);
    setExpenseError(null);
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
    setExpenseError(null);

    if (!description.trim() || !amountCents || amountCents <= 0) {
      setExpenseError("Informe uma descrição e um valor válido maior que zero.");
      return;
    }
    if (splitAmongIds.length === 0) {
      setExpenseError("Selecione pelo menos uma pessoa no rateio.");
      return;
    }

    const effectivePaidBy = isAdmin ? paidById : selectedParticipantId || paidById;
    if (!effectivePaidBy) {
      setExpenseError("Selecione quem pagou a despesa.");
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
      setExpenseError((err as Error).message);
    } finally {
      setSavingExpense(false);
    }
  }

  function handleDeleteExpense(expense: Expense) {
    if (!event) return;
    setPendingDeleteExpense(expense);
  }

  async function confirmDeleteExpense() {
    if (!event || !pendingDeleteExpense) return;
    setError(null);
    setDeletingExpense(true);
    try {
      const res = await api.deleteExpense(
        event.id,
        pendingDeleteExpense.id,
        isAdmin ? null : selectedParticipantId,
      );
      setEvent(res.event);
      if (editingExpenseId === pendingDeleteExpense.id) {
        cancelEditExpense();
      }
      setPendingDeleteExpense(null);
    } catch (err) {
      setError((err as Error).message);
      setPendingDeleteExpense(null);
    } finally {
      setDeletingExpense(false);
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

  function openEditEventDialog() {
    if (!event) return;
    setEditEventTitle(event.title);
    setEditEventDescription(event.description ?? "");
    setEditEventError(null);
    setEditEventDialogOpen(true);
  }

  function openRegisterPixDialog() {
    setRegisterPixValue("");
    setRegisterPixError(null);
    setRegisterPixOpen(true);
  }

  async function handleSaveOwnPix(e: FormEvent) {
    e.preventDefault();
    if (!event || !currentParticipant) return;
    const trimmed = registerPixValue.trim();
    if (!trimmed) {
      setRegisterPixError("Informe uma chave Pix válida.");
      return;
    }

    setSavingOwnPix(true);
    setRegisterPixError(null);
    try {
      await api.updateParticipantPix(
        event.id,
        currentParticipant.id,
        trimmed,
        currentParticipant.id,
      );
      await loadData();
      setRegisterPixOpen(false);
      setRegisterPixValue("");
    } catch (err) {
      setRegisterPixError((err as Error).message);
    } finally {
      setSavingOwnPix(false);
    }
  }

  function openEditPixDialog() {
    if (!currentParticipant) return;
    setEditPixValue(currentParticipant.pixKey ?? "");
    setEditPixError(null);
    setEditPixDialogOpen(true);
  }

  async function handleAdminUpdateOwnPix(e: FormEvent) {
    e.preventDefault();
    if (!event || !currentParticipant) return;

    setSavingOwnPix(true);
    setEditPixError(null);
    try {
      await api.updateParticipantPix(
        event.id,
        currentParticipant.id,
        editPixValue.trim() || null,
        null,
      );
      await loadData();
      setEditPixDialogOpen(false);
    } catch (err) {
      setEditPixError((err as Error).message);
    } finally {
      setSavingOwnPix(false);
    }
  }

  async function handleToggleOwnPixError(hasError: boolean) {
    if (!event || !currentParticipant) return;
    setTogglingPixError(true);
    setError(null);
    try {
      await api.setParticipantPixError(
        event.id,
        currentParticipant.id,
        hasError,
        currentParticipant.id,
      );
      await loadData();
      setEditPixDialogOpen(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setTogglingPixError(false);
    }
  }

  function requestSettlementModeChange(
    mode: SettlementMode,
    centralId?: string | null,
  ) {
    if (!event) return;
    const resolvedCentralId =
      mode === "centralized"
        ? centralId ||
          event.centralParticipantId ||
          recommendCentralParticipantId(event.summary.balances) ||
          selectedParticipantId ||
          event.participants[0]?.id ||
          null
        : null;

    if (mode === "centralized" && !resolvedCentralId) {
      setError("Adicione pelo menos um participante para usar a divisão centralizada.");
      return;
    }

    const currentMode: SettlementMode = event.settlementMode ?? "minimized";
    const currentCentralId = event.centralParticipantId ?? null;
    if (mode === currentMode && resolvedCentralId === currentCentralId) {
      return;
    }

    setPendingSettlementChange({
      mode,
      centralParticipantId: resolvedCentralId,
    });
  }

  async function confirmSettlementModeChange() {
    if (!event || !pendingSettlementChange) return;

    setSavingSettlementMode(true);
    setError(null);
    try {
      const res = await api.updateSettlementMode(event.id, {
        settlementMode: pendingSettlementChange.mode,
        centralParticipantId: pendingSettlementChange.centralParticipantId,
      });
      setEvent(res.event);
      setPendingSettlementChange(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingSettlementMode(false);
    }
  }

  async function handleSaveEventDetails(e: React.FormEvent) {
    e.preventDefault();
    if (!event) return;
    setEditEventError(null);

    const nextTitle = editEventTitle.trim();
    if (!nextTitle) {
      setEditEventError("Informe o título do evento.");
      return;
    }
    if (editEventDescription.trim().length > 250) {
      setEditEventError("A descrição deve ter no máximo 250 caracteres.");
      return;
    }

    setSavingEventDetails(true);
    try {
      const res = await api.updateEvent(event.id, {
        title: nextTitle,
        description: editEventDescription,
      });
      setEvent((prev) =>
        prev ? { ...prev, title: res.event.title, description: res.event.description } : prev,
      );
      setEditEventDialogOpen(false);
    } catch (err) {
      setEditEventError((err as Error).message);
    } finally {
      setSavingEventDetails(false);
    }
  }

  async function confirmToggleEventStatus() {
    if (!event || !isAdmin) return;
    const nextStatus = event.status === "open" ? "closed" : "open";
    setTogglingEventStatus(true);
    setError(null);
    try {
      await api.updateEventStatus(event.id, nextStatus);
      setEvent({ ...event, status: nextStatus });
      setConfirmStatusDialogOpen(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setTogglingEventStatus(false);
    }
  }

  function openParticipantsDialog() {
    if (!event) return;
    setDraftParticipants(createDraftFromParticipants(event.participants));
    setNewParticipantName("");
    setNewParticipantPix("");
    setParticipantError(null);
    setShowAdminParticipants(true);
  }

  function closeParticipantsDialog() {
    if (savingParticipants) return;
    setShowAdminParticipants(false);
    setParticipantError(null);
    setPendingDeleteParticipant(null);
  }

  function handleAddDraftParticipant(e: React.FormEvent) {
    e.preventDefault();
    setParticipantError(null);
    const validation = validateNewDraftParticipant(draftParticipants, newParticipantName);
    if (!validation.valid) {
      setParticipantError(validation.error);
      return;
    }

    setDraftParticipants((prev) => [
      ...prev,
      {
        clientKey: createClientKey(),
        name: validation.name,
        pixKey: newParticipantPix.trim(),
      },
    ]);
    setNewParticipantName("");
    setNewParticipantPix("");
  }

  function updateDraftParticipantField(
    clientKey: string,
    field: "name" | "pixKey",
    value: string,
  ) {
    setParticipantError(null);
    setDraftParticipants((prev) =>
      prev.map((item) => (item.clientKey === clientKey ? { ...item, [field]: value } : item)),
    );
  }

  function handleRemoveDraftParticipant(item: DraftParticipantItem) {
    if (!event) return;
    setParticipantError(null);
    if (item.id && getParticipantDeletionInfo(event.expenses, item.id).kind !== "none") {
      setPendingDeleteParticipant({ clientKey: item.clientKey, id: item.id, name: item.name });
      return;
    }
    setDraftParticipants((prev) => prev.filter((p) => p.clientKey !== item.clientKey));
  }

  function confirmRemoveDraftParticipant() {
    if (!pendingDeleteParticipant) return;
    setDraftParticipants((prev) =>
      prev.filter((p) => p.clientKey !== pendingDeleteParticipant.clientKey),
    );
    setPendingDeleteParticipant(null);
  }

  async function handleSaveParticipants() {
    if (!event) return;
    setParticipantError(null);

    const validation = validateParticipantDraft(draftParticipants);
    if (!validation.valid) {
      setParticipantError(validation.error);
      return;
    }

    const { toDelete, toUpdate, toAdd } = diffParticipantDraft(
      event.participants,
      draftParticipants,
    );

    setSavingParticipants(true);
    try {
      for (const participant of toDelete) {
        await api.deleteParticipant(event.id, participant.id);
        if (selectedParticipantId === participant.id) {
          localStorage.removeItem(storageKey(event.id));
          setSelectedParticipantId(null);
        }
      }
      for (const participant of toUpdate) {
        await api.updateParticipant(event.id, participant.id, {
          name: participant.name,
          pixKey: participant.pixKey,
        });
      }
      for (const participant of toAdd) {
        await api.addParticipant(event.id, participant.name, participant.pixKey);
      }

      setShowAdminParticipants(false);
      await loadData();
      setEditPixDialogOpen(false);
    } catch (err) {
      setParticipantError((err as Error).message);
    } finally {
      setSavingParticipants(false);
    }
  }

  async function copyText(text: string, key: string) {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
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
  const showSettlement = canViewSettlement({ isAdmin, status: event.status });

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      {/* Cabeçalho estilo faixa superior (inspirado no Nubank) */}
      <header className="bg-emerald-600 text-white shadow-sm">
        <div className="mx-auto max-w-2xl px-4 pt-4 pb-6 space-y-4">
          {/* Barra superior: Voltar à esquerda | Ações Admin à direita */}
          <div className="flex items-center justify-between gap-3">
            <Link
              to={isAdmin ? "/admin" : "/"}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/25"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Voltar
            </Link>

            {isAdmin && (
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => copyText(`${window.location.origin}/e/${event.id}`, "event-link")}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
                  title={copiedKey === "event-link" ? "Link copiado!" : "Copiar link do evento"}
                  aria-label="Copiar link do evento"
                >
                  {copiedKey === "event-link" ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Share2 className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmStatusDialogOpen(true)}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
                  title={event.status === "open" ? "Fechar evento" : "Abrir evento"}
                  aria-label={event.status === "open" ? "Fechar evento" : "Abrir evento"}
                >
                  {event.status === "open" ? (
                    <LockOpen className="h-4 w-4" />
                  ) : (
                    <Lock className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={openEditEventDialog}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
                  title="Editar evento"
                  aria-label="Editar evento"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={openParticipantsDialog}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
                  title="Gerenciar participantes"
                  aria-label="Gerenciar participantes"
                >
                  <UserCog className="h-4 w-4" />
                </button>
                <Link
                  to="/admin"
                  className="rounded-full bg-white/20 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/30"
                >
                  Admin
                </Link>
              </div>
            )}
          </div>

          {/* Título, status, descrição e total do evento */}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-white">{event.title}</h1>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  event.status === "open"
                    ? "bg-white/20 text-white"
                    : "bg-slate-900/30 text-emerald-50"
                }`}
              >
                {event.status === "open" ? "Aberto" : "Encerrado"}
              </span>
            </div>
            {event.description && (
              <p className="mt-1.5 whitespace-pre-line text-sm text-emerald-50">
                {event.description}
              </p>
            )}
            <p className="mt-1.5 text-sm text-emerald-100">
              {canViewDetails ? (
                <>
                  {event.participants.length} pessoas · Total gasto:{" "}
                  <strong className="font-semibold text-white">
                    {formatCents(event.summary.totalSpentCents)}
                  </strong>
                </>
              ) : (
                "Identifique-se abaixo para visualizar os gastos e o fechamento."
              )}
            </p>
          </div>
        </div>
      </header>

      {/* Subheader de identidade */}
      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-2xl px-4 py-3">
          {currentParticipant ? (
            <div className="flex flex-wrap items-start justify-between gap-2 text-sm text-slate-600">
              <div>
                <span>
                  Participando como{" "}
                  <strong className="font-semibold text-slate-900">{currentParticipant.name}</strong>
                </span>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                  {currentParticipant.pixKey ? (
                    <>
                      <span
                        className={
                          currentParticipant.pixKeyError ? "font-medium text-rose-700" : undefined
                        }
                      >
                        Pix: {currentParticipant.pixKey}
                        {currentParticipant.pixKeyError && " (errado)"}
                      </span>
                      {canFlagOwnPixError({
                        selectedParticipantId,
                        participant: currentParticipant,
                      }) && (
                        <button
                          type="button"
                          onClick={openEditPixDialog}
                          className="font-medium text-emerald-700 hover:underline"
                        >
                          Editar
                        </button>
                      )}
                    </>
                  ) : (
                    canRegisterOwnPix({
                      selectedParticipantId,
                      participant: currentParticipant,
                    }) && (
                      <button
                        type="button"
                        onClick={openRegisterPixDialog}
                        className="font-medium text-emerald-700 hover:underline"
                      >
                        Cadastrar Pix
                      </button>
                    )
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelfJoinOpen(false);
                  setSelfJoinError(null);
                  setChoosingIdentity(true);
                }}
                className="text-xs font-medium text-emerald-700 hover:underline"
              >
                Sou outra pessoa
              </button>
            </div>
          ) : (
            <div>
              <p className="text-sm font-medium text-slate-800">Quem é você neste evento?</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {event.participants.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => selectIdentity(p.id)}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:border-emerald-400 hover:bg-white"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
              {renderSelfJoinSection()}
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-2xl space-y-6 px-4 pt-6">

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {/* Conteúdo do evento (visível apenas após identificação, ou para admin) */}
        {canViewDetails && (
          <>
        {/* Destaque do saldo individual */}
        {showSettlement && currentBalance && (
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

        {/* Ação administrativa de status / aviso de evento encerrado */}
        {isAdmin ? (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setConfirmStatusDialogOpen(true)}
              className={`inline-flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium shadow-2xs transition sm:w-auto ${
                event.status === "open"
                  ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                  : "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
              }`}
            >
              {event.status === "open" ? (
                <>
                  <Lock className="h-4 w-4" />
                  Fechar evento
                </>
              ) : (
                <>
                  <LockOpen className="h-4 w-4" />
                  Abrir evento
                </>
              )}
            </button>
          </div>
        ) : (
          event.status === "closed" && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
              Este evento foi encerrado pelo administrador e não aceita mais novos gastos.
            </div>
          )
        )}

        {/* Lista de despesas */}
        {(() => {
          const activeTab: ExpenseTab = selectedParticipantId ? expenseTab : "all";
          const myExpensesCount = selectedParticipantId
            ? filterExpensesForTab(event.expenses, "mine", selectedParticipantId).length
            : 0;
          const visibleExpenses = filterExpensesForTab(
            event.expenses,
            activeTab,
            selectedParticipantId,
          );

          return (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-slate-900">Despesas</h2>
                {canModifyExpenses && (
                  <button
                    type="button"
                    onClick={openNewExpenseDialog}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white shadow-xs hover:bg-emerald-700 sm:text-sm"
                  >
                    <Plus className="h-4 w-4" />
                    Lançar despesa
                  </button>
                )}
              </div>

              {selectedParticipantId && (
                <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-medium">
                    <button
                      type="button"
                      onClick={() => setExpenseTab("mine")}
                      className={`rounded-lg px-3 py-1.5 transition ${
                        activeTab === "mine"
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Minhas despesas ({myExpensesCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpenseTab("all")}
                      className={`rounded-lg px-3 py-1.5 transition ${
                        activeTab === "all"
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Todas as despesas ({event.expenses.length})
                    </button>
                  </div>
                )}

              {visibleExpenses.length === 0 ? (
                <p className="text-sm text-slate-500">
                  {activeTab === "mine"
                    ? "Você ainda não pagou nenhuma despesa."
                    : "Nenhuma despesa lançada ainda."}
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {visibleExpenses.map((expense) => {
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
          );
        })()}

        {/* Fechamento e Resumo por pessoa (visível após fechar, ou sempre para o admin) */}
        {showSettlement && (
          <>
            {/* Fechamento / Transferências */}
            {(() => {
              const sortedTransfers = sortTransfersForUser(
                event.summary.transfers,
                selectedParticipantId,
              );
              const activeSettlementTab: SettlementTab = selectedParticipantId
                ? settlementTab
                : "all";
              const payingCount = selectedParticipantId
                ? filterTransfersForTab(sortedTransfers, "paying", selectedParticipantId).length
                : 0;
              const receivingCount = selectedParticipantId
                ? filterTransfersForTab(sortedTransfers, "receiving", selectedParticipantId).length
                : 0;
              const visibleTransfers = filterTransfersForTab(
                sortedTransfers,
                activeSettlementTab,
                selectedParticipantId,
              );

              const centralParticipant = event.centralParticipantId
                ? participantMap.get(event.centralParticipantId) ?? null
                : null;
              const currentMode: SettlementMode = event.settlementMode ?? "minimized";
              const recommendedCentralId = recommendCentralParticipantId(event.summary.balances);

              return (
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-semibold text-slate-900">Fechamento</h2>
                      {currentMode === "centralized" && centralParticipant && (
                        <p className="mt-0.5 text-xs text-slate-500">
                          Divisão centralizada em{" "}
                          <strong className="text-slate-700">{centralParticipant.name}</strong>{" "}
                          (recebe todos os Pix e paga quem precisa receber).
                        </p>
                      )}
                    </div>
                    <CopyWhatsAppButton
                      event={event}
                      copied={copiedKey === "whatsapp-settlement"}
                      onCopy={(text) => void copyText(text, "whatsapp-settlement")}
                    />
                  </div>

                  {isAdmin && event.status === "open" && event.participants.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-700">
                          Modo de divisão
                        </span>
                        <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 text-xs font-medium">
                          <button
                            type="button"
                            disabled={savingSettlementMode}
                            onClick={() => requestSettlementModeChange("minimized")}
                            className={`rounded-md px-2.5 py-1 transition disabled:opacity-50 ${
                              currentMode === "minimized"
                                ? "bg-white text-slate-900 shadow-2xs"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            Divisão mínima
                          </button>
                          <button
                            type="button"
                            disabled={savingSettlementMode}
                            onClick={() => requestSettlementModeChange("centralized")}
                            className={`rounded-md px-2.5 py-1 transition disabled:opacity-50 ${
                              currentMode === "centralized"
                                ? "bg-white text-slate-900 shadow-2xs"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            Divisão centralizada
                          </button>
                        </div>
                      </div>
                      {currentMode === "centralized" && (
                        <div className="flex flex-wrap items-center gap-2">
                          <label
                            htmlFor="central-participant-select"
                            className="text-xs text-slate-600"
                          >
                            Pessoa central:
                          </label>
                          <select
                            id="central-participant-select"
                            disabled={savingSettlementMode}
                            value={event.centralParticipantId ?? ""}
                            onChange={(e) =>
                              requestSettlementModeChange("centralized", e.target.value)
                            }
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-emerald-500 focus:outline-none disabled:opacity-50"
                          >
                            {event.participants.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                                {p.id === recommendedCentralId ? " (Recomendado)" : ""}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  )}

                  {selectedParticipantId && sortedTransfers.length > 0 && (
                    <div className="grid w-full grid-cols-3 rounded-xl bg-slate-100 p-1 text-[11px] font-medium sm:inline-flex sm:w-auto sm:text-xs">
                      <button
                        type="button"
                        onClick={() => setSettlementTab("paying")}
                        className={`whitespace-nowrap rounded-lg px-2 py-1.5 text-center transition sm:px-3 ${
                          activeSettlementTab === "paying"
                            ? "bg-white text-slate-900 shadow-2xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Eu pago ({payingCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setSettlementTab("receiving")}
                        className={`whitespace-nowrap rounded-lg px-2 py-1.5 text-center transition sm:px-3 ${
                          activeSettlementTab === "receiving"
                            ? "bg-white text-slate-900 shadow-2xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Me pagam ({receivingCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setSettlementTab("all")}
                        className={`whitespace-nowrap rounded-lg px-2 py-1.5 text-center transition sm:px-3 ${
                          activeSettlementTab === "all"
                            ? "bg-white text-slate-900 shadow-2xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Todos ({sortedTransfers.length})
                      </button>
                    </div>
                  )}

                  {event.summary.transfers.some((t) => t.toPixKeyError && !t.isPaid) && (
                    <div className="mb-3 flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      <span>
                        <strong>Pendência de chave Pix:</strong> há participante(s) com a chave Pix
                        sinalizada como incorreta. Aguarde a correção pelo administrador antes de
                        fazer o pagamento.
                      </span>
                    </div>
                  )}

                  {visibleTransfers.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      {activeSettlementTab === "paying"
                        ? "Você não precisa pagar ninguém."
                        : activeSettlementTab === "receiving"
                          ? "Ninguém precisa pagar você."
                          : "Nenhuma transferência pendente no momento."}
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {visibleTransfers.map((t) => {
                    const key = `${t.fromId}-${t.toId}-${t.amountCents}`;
                    const isUserPaying =
                      Boolean(selectedParticipantId) && t.fromId === selectedParticipantId;
                    const isUserReceiving =
                      Boolean(selectedParticipantId) && t.toId === selectedParticipantId;
                    const hasPixError = Boolean(t.toPixKeyError && !t.isPaid);
                    return (
                      <div
                        key={key}
                        className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center ${
                          t.isPaid
                            ? "border-emerald-200 bg-emerald-50/60"
                            : hasPixError
                              ? "border-2 border-rose-300 bg-rose-50/70"
                              : isUserPaying
                                ? "border-2 border-amber-400 bg-amber-50/60 shadow-2xs"
                                : isUserReceiving
                                  ? "border-2 border-sky-400 bg-sky-50/60 shadow-2xs"
                                  : "border-slate-200 bg-slate-50"
                        }`}
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5 text-sm">
                            <strong
                              className={t.isPaid ? "text-slate-500 line-through" : "text-slate-900"}
                            >
                              {t.fromName}
                            </strong>
                            <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                            <strong
                              className={t.isPaid ? "text-slate-500 line-through" : "text-slate-900"}
                            >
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
                          {hasPixError ? (
                            <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg bg-rose-100 px-2.5 py-1 text-xs font-medium text-rose-800">
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                              Pix incorreto — não pague ainda (aguardando correção do administrador)
                            </div>
                          ) : (
                            t.toPixKey && (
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
                            )
                          )}
                        </div>

                        {canToggleTransferPaid({ isAdmin, selectedParticipantId, transfer: t }) ? (
                          <button
                            type="button"
                            disabled={hasPixError}
                            title={
                              hasPixError
                                ? "Aguardando correção da chave Pix pelo administrador"
                                : undefined
                            }
                            onClick={() => handleToggleTransferPaid(t)}
                            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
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

                  <div className="border-t border-slate-100 pt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setPersonSummaryDialogOpen(true)}
                      className="text-xs font-medium text-emerald-700 hover:underline"
                    >
                      Detalhamento por pessoa
                    </button>
                  </div>
                </section>
              );
            })()}
          </>
        )}
          </>
        )}
      </div>

      <OverlayScreen
        open={personSummaryDialogOpen}
        onClose={() => setPersonSummaryDialogOpen(false)}
        title="Detalhamento por pessoa"
        subtitle="Quanto cada pessoa pagou em despesas, qual foi a sua parte e se recebe ou paga a diferença."
      >
        <div className="rounded-2xl border border-slate-200 bg-white px-5 py-2 shadow-xs divide-y divide-slate-100">
          {event.summary.balances.map((b) => (
            <div key={b.participantId} className="py-3.5">
              <p className="text-sm font-medium text-slate-900">{b.name}</p>
              <p className="mt-0.5 text-right text-xs text-slate-500">
                Pagou {formatCents(b.totalPaidCents)} · Sua parte {formatCents(b.totalOwedCents)}
              </p>
              <p
                className={`mt-0.5 text-right text-sm font-semibold ${
                  b.netCents > 0
                    ? "text-emerald-700"
                    : b.netCents < 0
                      ? "text-rose-600"
                      : "text-slate-500"
                }`}
              >
                {b.netCents > 0
                  ? `Recebe ${formatCents(b.netCents)}`
                  : b.netCents < 0
                    ? `Paga ${formatCents(-b.netCents)}`
                    : "Quitado"}
              </p>
            </div>
          ))}
        </div>
      </OverlayScreen>

      <Dialog
        open={editPixDialogOpen && Boolean(currentParticipant?.pixKey)}
        onClose={() => {
          if (!togglingPixError && !savingOwnPix) setEditPixDialogOpen(false);
        }}
        title="Minha chave Pix"
        disableClose={togglingPixError || savingOwnPix}
      >
        {currentParticipant?.pixKey &&
          (isAdmin ? (
            <form onSubmit={handleAdminUpdateOwnPix} className="space-y-4">
              {editPixError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                  {editPixError}
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-slate-700">Chave Pix</label>
                <input
                  type="text"
                  value={editPixValue}
                  onChange={(e) => setEditPixValue(e.target.value)}
                  placeholder="CPF, e-mail, telefone ou chave aleatória (vazio para remover)"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  autoFocus
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={savingOwnPix}
                  onClick={() => setEditPixDialogOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingOwnPix}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {savingOwnPix ? "Salvando..." : "Salvar"}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div>
                <span className="block text-xs font-medium text-slate-500">Chave cadastrada</span>
                <p className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 break-all">
                  {currentParticipant.pixKey}
                </p>
              </div>
              <p className="text-xs text-slate-500">
                Por segurança, apenas o administrador do evento pode alterar uma chave Pix já
                cadastrada. Se ela estiver incorreta, sinalize abaixo para avisar todos a não
                realizarem o pagamento até a correção.
              </p>
              {currentParticipant.pixKeyError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>
                    Sua chave Pix está sinalizada como incorreta. Os pagamentos para você estão
                    pausados visualmente até o administrador atualizá-la.
                  </span>
                </div>
              )}
              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={togglingPixError}
                  onClick={() => setEditPixDialogOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Fechar
                </button>
                {currentParticipant.pixKeyError ? (
                  <button
                    type="button"
                    disabled={togglingPixError}
                    onClick={() => void handleToggleOwnPixError(false)}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {togglingPixError ? "Salvando..." : "Desmarcar erro no Pix"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={togglingPixError}
                    onClick={() => void handleToggleOwnPixError(true)}
                    className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    {togglingPixError ? "Salvando..." : "Marcar Pix como errado"}
                  </button>
                )}
              </div>
            </div>
          ))}
      </Dialog>

      <Dialog
        open={choosingIdentity}
        onClose={() => {
          if (!joiningEvent) {
            setChoosingIdentity(false);
            setSelfJoinOpen(false);
            setSelfJoinError(null);
          }
        }}
        title="Quem é você neste evento?"
      >
        <p className="text-xs text-slate-500">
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
        {renderSelfJoinSection()}
        <div className="mt-5 flex justify-end">
          <button
            type="button"
            disabled={joiningEvent}
            onClick={() => {
              setChoosingIdentity(false);
              setSelfJoinOpen(false);
              setSelfJoinError(null);
            }}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancelar
          </button>
        </div>
      </Dialog>

      <Dialog
        open={registerPixOpen && Boolean(currentParticipant)}
        onClose={() => {
          if (!savingOwnPix) setRegisterPixOpen(false);
        }}
        title="Cadastrar minha chave Pix"
        disableClose={savingOwnPix}
      >
        <p className="mb-3 text-xs text-slate-500">
          Você pode cadastrar sua chave Pix uma única vez. Depois de salva, apenas o administrador
          poderá alterá-la.
        </p>
        {registerPixError && (
          <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
            {registerPixError}
          </div>
        )}
        <form onSubmit={handleSaveOwnPix} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700">Chave Pix</label>
            <input
              type="text"
              value={registerPixValue}
              onChange={(e) => setRegisterPixValue(e.target.value)}
              placeholder="CPF, e-mail, telefone ou chave aleatória"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              autoFocus
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={savingOwnPix}
              onClick={() => setRegisterPixOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingOwnPix}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {savingOwnPix ? "Salvando..." : "Salvar Pix"}
            </button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={isAdmin && editEventDialogOpen}
        onClose={() => {
          if (!savingEventDetails) setEditEventDialogOpen(false);
        }}
        title="Editar evento"
        maxWidth="lg"
        disableClose={savingEventDetails}
      >
        {editEventError && (
          <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
            {editEventError}
          </div>
        )}

        <form onSubmit={handleSaveEventDetails} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700">Nome do evento</label>
            <input
              type="text"
              value={editEventTitle}
              onChange={(e) => setEditEventTitle(e.target.value)}
              placeholder="Ex: Churrasco de Sábado"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              autoFocus
              required
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label className="block text-sm font-medium text-slate-700">
                Descrição (opcional)
              </label>
              <span className="text-xs text-slate-400">{editEventDescription.length}/250</span>
            </div>
            <textarea
              value={editEventDescription}
              onChange={(e) => setEditEventDescription(e.target.value)}
              maxLength={250}
              rows={2}
              placeholder="Ex: Chácara do João, a partir das 12h"
              className="mt-1 w-full resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={savingEventDetails}
              onClick={() => setEditEventDialogOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingEventDetails}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
            >
              {savingEventDetails ? "Salvando..." : "Salvar alterações"}
            </button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={isAdmin && showAdminParticipants}
        onClose={closeParticipantsDialog}
        title={`Gerenciar Participantes (${draftParticipants.length})`}
        maxWidth="lg"
        disableClose={savingParticipants}
      >
        <div className="space-y-4">
          {participantError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
              {participantError}
            </div>
          )}

          <form onSubmit={handleAddDraftParticipant} className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={newParticipantName}
              onChange={(e) => setNewParticipantName(e.target.value)}
              placeholder="Novo participante"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
            <input
              type="text"
              value={newParticipantPix}
              onChange={(e) => setNewParticipantPix(e.target.value)}
              placeholder="Chave Pix (opcional)"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={savingParticipants}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" />
              Adicionar
            </button>
          </form>

          <div className="space-y-2">
            {draftParticipants.map((p) => (
              <div
                key={p.clientKey}
                className="grid grid-cols-[1fr_auto] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 sm:grid-cols-[1fr_1fr_auto]"
              >
                <input
                  type="text"
                  value={p.name}
                  onChange={(e) => updateDraftParticipantField(p.clientKey, "name", e.target.value)}
                  placeholder="Nome"
                  className="min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={savingParticipants}
                  onClick={() => handleRemoveDraftParticipant(p)}
                  className="shrink-0 rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 sm:order-3"
                  title={`Remover ${p.name || "participante"}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
                <input
                  type="text"
                  value={p.pixKey}
                  onChange={(e) =>
                    updateDraftParticipantField(p.clientKey, "pixKey", e.target.value)
                  }
                  placeholder="Chave Pix (opcional)"
                  className={`col-span-2 min-w-0 rounded-lg border bg-white px-3 py-1.5 text-sm focus:border-emerald-500 focus:outline-none sm:order-2 sm:col-span-1 ${
                    p.id && participantMap.get(p.id)?.pixKeyError
                      ? "border-rose-400 bg-rose-50/50"
                      : "border-slate-200"
                  }`}
                />
                {p.id && participantMap.get(p.id)?.pixKeyError && (
                  <span className="col-span-2 inline-flex items-center gap-1 text-xs font-medium text-rose-700 sm:order-4 sm:col-span-3">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Participante sinalizou que esta chave Pix está errada — salve uma nova chave
                    para resolver.
                  </span>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              disabled={savingParticipants}
              onClick={closeParticipantsDialog}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={savingParticipants}
              onClick={() => void handleSaveParticipants()}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {savingParticipants ? "Salvando..." : "Salvar participantes"}
            </button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={expenseDialogOpen}
        onClose={cancelEditExpense}
        title={editingExpenseId ? "Editar despesa" : "Lançar despesa"}
        maxWidth="lg"
        disableClose={savingExpense}
      >
        {expenseError && (
          <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
            {expenseError}
          </div>
        )}

        <form onSubmit={handleSaveExpense} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600">O que foi?</label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Ex: Picanha, Cerveja, Gelo"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                    autoFocus
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">Valor (R$)</label>
                  <CurrencyInput
                    value={amountCents}
                    onChange={setAmountCents}
                    placeholder="Ex: R$ 120,50"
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

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={savingExpense}
                  onClick={cancelEditExpense}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancelar
                </button>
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
              </div>
            </form>
      </Dialog>

      {(() => {
        const deletionInfo =
          pendingDeleteParticipant?.id
            ? getParticipantDeletionInfo(event.expenses, pendingDeleteParticipant.id)
            : null;
        const isWarning = deletionInfo?.kind === "has_expenses";
        const isSplitOnly = deletionInfo?.kind === "split_only";

        return (
          <Dialog
            open={Boolean(pendingDeleteParticipant)}
            onClose={() => setPendingDeleteParticipant(null)}
            title={
              pendingDeleteParticipant
                ? `Remover "${pendingDeleteParticipant.name}" do evento?`
                : ""
            }
            icon={
              isWarning ? (
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                  <AlertTriangle className="h-4 w-4" />
                </span>
              ) : undefined
            }
          >
            {isWarning && deletionInfo ? (
              <div className="space-y-2 text-sm text-slate-600">
                <p>
                  <strong className="text-slate-900">Atenção:</strong> esta pessoa possui{" "}
                  <strong>{deletionInfo.paidCount}</strong> despesa(s) lançada(s) no próprio nome
                  {deletionInfo.splitOnlyCount > 0
                    ? ` e participa do rateio de ${deletionInfo.splitOnlyCount} outra(s) despesa(s)`
                    : ""}
                  .
                </p>
                <p>
                  Ao salvar os participantes, todas as despesas pagas por &ldquo;
                  {pendingDeleteParticipant?.name}&rdquo; serão apagadas e o rateio do evento será
                  recalculado.
                </p>
              </div>
            ) : isSplitOnly && deletionInfo ? (
              <p className="text-sm text-slate-600">
                &ldquo;{pendingDeleteParticipant?.name}&rdquo; participa do rateio de{" "}
                <strong>{deletionInfo.splitOnlyCount}</strong> despesa(s). Ao salvar os
                participantes, o valor dessas despesas será redistribuído entre os demais.
              </p>
            ) : (
              <p className="text-sm text-slate-600">
                Essa pessoa não possui despesas nem rateios vinculados. Deseja remover do evento?
              </p>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteParticipant(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmRemoveDraftParticipant}
                className={`rounded-xl px-4 py-2 text-sm font-medium text-white ${
                  isWarning
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-slate-900 hover:bg-slate-800"
                }`}
              >
                {isWarning ? "Remover mesmo assim" : "Confirmar remoção"}
              </button>
            </div>
          </Dialog>
        );
      })()}

      <Dialog
        open={Boolean(pendingDeleteExpense)}
        onClose={() => setPendingDeleteExpense(null)}
        title={pendingDeleteExpense ? `Apagar "${pendingDeleteExpense.description}"?` : ""}
        disableClose={deletingExpense}
      >
        <p className="text-sm text-slate-600">
          Tem certeza que deseja apagar esta despesa? O rateio e os saldos do evento serão
          recalculados.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={deletingExpense}
            onClick={() => setPendingDeleteExpense(null)}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={deletingExpense}
            onClick={() => void confirmDeleteExpense()}
            className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {deletingExpense ? "Apagando..." : "Apagar despesa"}
          </button>
        </div>
      </Dialog>

      <Dialog
        open={confirmStatusDialogOpen}
        onClose={() => {
          if (!togglingEventStatus) setConfirmStatusDialogOpen(false);
        }}
        title={event.status === "open" ? "Fechar evento?" : "Abrir evento?"}
        disableClose={togglingEventStatus}
      >
        <p className="text-sm text-slate-600">
          {event.status === "open"
            ? "Ao fechar o evento, o fechamento ficará visível para todos os participantes e não será mais possível lançar gastos nem alterar o modo de divisão."
            : "Ao abrir o evento, os participantes voltarão a poder lançar gastos e você poderá alterar o modo de divisão."}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={togglingEventStatus}
            onClick={() => setConfirmStatusDialogOpen(false)}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={togglingEventStatus}
            onClick={() => void confirmToggleEventStatus()}
            className={`rounded-xl px-4 py-2 text-sm font-medium text-white disabled:opacity-50 ${
              event.status === "open"
                ? "bg-amber-600 hover:bg-amber-700"
                : "bg-emerald-600 hover:bg-emerald-700"
            }`}
          >
            {togglingEventStatus
              ? "Salvando..."
              : event.status === "open"
                ? "Fechar evento"
                : "Abrir evento"}
          </button>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(pendingSettlementChange)}
        onClose={() => {
          if (!savingSettlementMode) setPendingSettlementChange(null);
        }}
        title="Alterar modo de divisão"
        disableClose={savingSettlementMode}
      >
        {pendingSettlementChange && (
          <>
            <p className="text-sm text-slate-600">
              {pendingSettlementChange.mode === "centralized" ? (
                <>
                  Deseja alterar o fechamento para <strong>divisão centralizada</strong> em{" "}
                  <strong>
                    {participantMap.get(pendingSettlementChange.centralParticipantId ?? "")?.name ??
                      "pessoa selecionada"}
                  </strong>
                  ? As transferências serão recalculadas para passar por essa pessoa.
                </>
              ) : (
                <>
                  Deseja alterar o fechamento para <strong>divisão mínima</strong>? As
                  transferências serão recalculadas para o menor número possível de pagamentos.
                </>
              )}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={savingSettlementMode}
                onClick={() => setPendingSettlementChange(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={savingSettlementMode}
                onClick={() => void confirmSettlementModeChange()}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {savingSettlementMode ? "Salvando..." : "Confirmar alteração"}
              </button>
            </div>
          </>
        )}
      </Dialog>
    </div>
  );
}
