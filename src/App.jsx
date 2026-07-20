import React, { useState, useMemo, useRef, useEffect } from "react";
import {
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  Wallet,
  PieChart as PieIcon,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  X,
  Plus,
  CalendarClock,
  AlertTriangle,
  CheckCircle2,
  Briefcase,
} from "lucide-react";

// ---------- Dados iniciais (vazio - clean slate) ----------
const TRANSFERENCIAS_INICIAIS = [];

const CORES_ROSCA = ["#1E3A8A", "#1D4ED8", "#2563EB", "#3B82F6", "#60A5FA", "#93C5FD"];
const NOMES_MES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];
const NOMES_MES_ABREV = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const DIAS_SEMANA = ["D", "S", "T", "Q", "Q", "S", "S"];

const formatEUR = (n) => `${Math.round(n).toLocaleString("pt-PT")} €`;
const formatDataCurta = (dataStr) => {
  const d = new Date(dataStr + "T00:00:00");
  return d.toLocaleDateString("pt-PT", { day: "2-digit", month: "short" });
};
const formatDataLonga = (dataStr) => {
  const d = new Date(dataStr + "T00:00:00");
  return d.toLocaleDateString("pt-PT", { day: "2-digit", month: "long", year: "numeric" });
};
const inicioDoDia = (d) => {
  const novo = new Date(d);
  novo.setHours(0, 0, 0, 0);
  return novo;
};

// ---------- Guardar dados de forma segura ----------
// Usa window.storage quando disponível (ambiente Claude); caso contrário
// (ex: StackBlitz, navegador normal) usa localStorage como alternativa.
// Tudo protegido com try/catch para nunca rebentar a app.
async function obterGuardado(chave) {
  try {
    if (typeof window !== "undefined" && window.storage) {
      const resultado = await window.storage.get(chave, false);
      return resultado ? resultado.value : null;
    }
  } catch (e) {
    // ignora e tenta localStorage
  }
  try {
    if (typeof localStorage !== "undefined") {
      return localStorage.getItem(chave);
    }
  } catch (e) {}
  return null;
}

async function guardarDado(chave, valor) {
  try {
    if (typeof window !== "undefined" && window.storage) {
      await window.storage.set(chave, valor, false);
      return;
    }
  } catch (e) {
    // ignora e tenta localStorage
  }
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(chave, valor);
    }
  } catch (e) {}
}

// Formula: agrupa todas as transferências por mês, separando o que já foi
// recebido do que ainda está agendado (valor total a receber nesse mês).
// Ajusta-se automaticamente sempre que os dados mudam (nova transferência,
// nova marcação como recebida, etc.).
function agruparPorMes(lista) {
  const mapa = {};
  lista.forEach((t) => {
    const d = new Date(t.data + "T00:00:00");
    const chave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    if (!mapa[chave]) mapa[chave] = { recebido: 0, agendado: 0 };
    if (t.estado === "recebido") mapa[chave].recebido += t.valor;
    else mapa[chave].agendado += t.valor;
  });
  const entradas = Object.entries(mapa).sort(([a], [b]) => a.localeCompare(b));

  // Se os dados abrangerem mais do que um ano, mostra o ano junto ao mês
  // (ex: "Jan 26", "Jan 27") para não haver ambiguidade no gráfico.
  const anos = new Set(entradas.map(([chave]) => chave.split("-")[0]));
  const mostrarAno = anos.size > 1;

  return entradas.map(([chave, valores]) => {
    const [anoStr, mesStr] = chave.split("-");
    const mesIndex = Number(mesStr) - 1;
    const rotulo = mostrarAno
      ? `${NOMES_MES_ABREV[mesIndex]} ${anoStr.slice(2)}`
      : NOMES_MES_ABREV[mesIndex];
    return { mes: rotulo, ...valores };
  });
}

// ---------- Campo de valor com formatação de dinheiro ----------
// Mostra sempre o símbolo € fixo à esquerda e formata o número com
// separador de milhares em pt-PT enquanto o utilizador escreve. Guarda
// internamente apenas dígitos (euros inteiros, sem cêntimos).
function CampoValor({ value, onChange, placeholder = "Valor" }) {
  const valorFormatado = value ? Number(value).toLocaleString("pt-PT") : "";
  const handleChange = (e) => {
    const digitos = e.target.value.replace(/\D/g, "");
    const semZerosExtra = digitos.replace(/^0+(?=\d)/, "");
    onChange(semZerosExtra);
  };
  return (
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono pointer-events-none" style={{ fontSize: "16px" }}>
        €
      </span>
      <input
        type="text"
        inputMode="numeric"
        placeholder={placeholder}
        value={valorFormatado}
        onChange={handleChange}
        className="w-full rounded-xl border border-blue-100 bg-blue-50/50 pl-8 pr-3 py-2.5 font-mono text-slate-700 outline-none focus:border-blue-400"
        style={{ fontSize: "16px" }}
      />
    </div>
  );
}

// ---------- Toast com opção de desfazer ----------
function Toast({ mensagem, onDesfazer, onFechar }) {
  return (
    <div
      className="fixed left-4 right-4 z-[60] flex items-center justify-between gap-3 rounded-2xl bg-slate-900 text-white px-4 py-3 shadow-xl"
      style={{ bottom: "calc(150px + env(safe-area-inset-bottom))" }}
    >
      <span className="text-sm">{mensagem}</span>
      <div className="flex items-center gap-3 shrink-0">
        <button
          onClick={onDesfazer}
          className="text-sm font-semibold text-blue-300 transition active:scale-95"
        >
          Desfazer
        </button>
        <button onClick={onFechar} className="text-slate-400 transition active:scale-95">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}

// ---------- App principal ----------
export default function FinanceAgentApp() {
  const [tab, setTab] = useState("inicio");
  const [transferencias, setTransferencias] = useState(TRANSFERENCIAS_INICIAIS);
  const [carregado, setCarregado] = useState(false);

  // Carrega as transferências guardadas assim que a app abre.
  useEffect(() => {
    (async () => {
      try {
        const valor = await obterGuardado("transferencias");
        if (valor) {
          setTransferencias(JSON.parse(valor));
        }
      } catch (e) {
        // Ainda não existe nada guardado (primeira utilização) - ignora.
      } finally {
        setCarregado(true);
      }
    })();
  }, []);

  // Guarda automaticamente sempre que as transferências mudam, depois de
  // o carregamento inicial ter terminado (para não sobrepor os dados
  // guardados com a lista vazia inicial).
  useEffect(() => {
    if (!carregado) return;
    guardarDado("transferencias", JSON.stringify(transferencias)).catch(() => {});
  }, [transferencias, carregado]);

  // ---------- Toast de "desfazer" ----------
  const [toast, setToast] = useState(null);
  const toastTimeout = useRef(null);
  const mostrarToast = (mensagem, desfazer) => {
    if (toastTimeout.current) clearTimeout(toastTimeout.current);
    setToast({ mensagem, desfazer });
    toastTimeout.current = setTimeout(() => setToast(null), 5000);
  };
  const fecharToast = () => {
    if (toastTimeout.current) clearTimeout(toastTimeout.current);
    setToast(null);
  };

  // Formula: obtém sempre a data real de "hoje", para o calendário e os
  // avisos se ajustarem automaticamente ao dia em que a app é aberta.
  const hoje = useMemo(() => inicioDoDia(new Date()), []);

  const marcarComoRecebido = (id) => {
    const anterior = transferencias.find((t) => t.id === id);
    if (!anterior || anterior.estado === "recebido") return;
    setTransferencias((prev) => prev.map((t) => (t.id === id ? { ...t, estado: "recebido" } : t)));
    mostrarToast("Marcado como recebido", () => {
      setTransferencias((prev) => prev.map((t) => (t.id === id ? { ...t, estado: anterior.estado } : t)));
      fecharToast();
    });
  };

  const [editando, setEditando] = useState(null);
  const atualizarTransferencia = (id, dados) => {
    setTransferencias((prev) => prev.map((t) => (t.id === id ? { ...t, ...dados } : t)));
  };
  const eliminarTransferencia = (id) => {
    const removida = transferencias.find((t) => t.id === id);
    setTransferencias((prev) => prev.filter((t) => t.id !== id));
    setEditando(null);
    if (removida) {
      mostrarToast("Transferência eliminada", () => {
        setTransferencias((prev) => [...prev, removida]);
        fecharToast();
      });
    }
  };

  const recebidas = useMemo(
    () => transferencias.filter((t) => t.estado === "recebido").sort((a, b) => new Date(b.data) - new Date(a.data)),
    [transferencias]
  );
  const agendadas = useMemo(
    () => transferencias.filter((t) => t.estado === "agendado").sort((a, b) => new Date(a.data) - new Date(b.data)),
    [transferencias]
  );
  const futuras = useMemo(() => agendadas.filter((t) => new Date(t.data + "T00:00:00") >= hoje), [agendadas, hoje]);
  const atrasadas = useMemo(() => agendadas.filter((t) => new Date(t.data + "T00:00:00") < hoje), [agendadas, hoje]);

  const totalRecebido = useMemo(() => recebidas.reduce((s, t) => s + t.valor, 0), [recebidas]);
  const totalAgendado = useMemo(() => agendadas.reduce((s, t) => s + t.valor, 0), [agendadas]);
  const ultimas4 = recebidas.slice(0, 4);
  const proximaTransferencia = futuras[0];

  return (
    <div
      className="h-[100svh] w-screen bg-white flex flex-col overflow-hidden"
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      <style>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
        {tab === "inicio" && (
          <HomeTab
            setTab={setTab}
            totalRecebido={totalRecebido}
            totalAgendado={totalAgendado}
            recebidas={recebidas}
            agendadas={agendadas}
            ultimas4={ultimas4}
            proximaTransferencia={proximaTransferencia}
            atrasadas={atrasadas}
            hoje={hoje}
            marcarComoRecebido={marcarComoRecebido}
            abrirEdicao={setEditando}
          />
        )}
        {tab === "resumo" && (
          <ResumoTab recebidas={recebidas} totalRecebido={totalRecebido} abrirEdicao={setEditando} />
        )}
        {tab === "calendario" && (
          <CalendarioTab
            transferencias={transferencias}
            setTransferencias={setTransferencias}
            hoje={hoje}
            marcarComoRecebido={marcarComoRecebido}
            abrirEdicao={setEditando}
          />
        )}
      </div>
      <BottomNav tab={tab} setTab={setTab} />

      {editando && (
        <EditarTransferenciaModal
          transferencia={editando}
          onClose={() => setEditando(null)}
          onGuardar={atualizarTransferencia}
          onEliminar={eliminarTransferencia}
        />
      )}

      {toast && (
        <Toast mensagem={toast.mensagem} onDesfazer={toast.desfazer} onFechar={fecharToast} />
      )}

      {!carregado && (
        <div className="fixed inset-0 bg-white flex items-center justify-center z-[70]">
          <p className="text-sm text-slate-400">A carregar...</p>
        </div>
      )}
    </div>
  );
}

// ---------- Modal de edição (partilhado por todas as tabs) ----------
function EditarTransferenciaModal({ transferencia, onClose, onGuardar, onEliminar }) {
  const [form, setForm] = useState({
    jogador: transferencia.jogador,
    clube: transferencia.clube,
    valor: transferencia.valor,
    data: transferencia.data,
    estado: transferencia.estado,
  });
  const [confirmarEliminar, setConfirmarEliminar] = useState(false);

  const guardar = () => {
    if (!form.jogador || !form.clube || !form.valor || !form.data) return;
    onGuardar(transferencia.id, { ...form, valor: Number(form.valor) });
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-6 z-50" onClick={onClose}>
      <div className="w-full max-w-xs bg-white rounded-3xl p-6 shadow-xl relative" onClick={(e) => e.stopPropagation()}>
        <button onClick={onClose} className="absolute top-4 right-4 text-slate-400 transition active:scale-95">
          <X size={20} />
        </button>
        <p className="text-lg font-bold text-slate-800 mb-4">Editar transferência</p>

        <div className="flex gap-2 mb-3">
          <button
            onClick={() => setForm({ ...form, estado: "recebido" })}
            className={`flex-1 rounded-xl py-2 text-xs font-semibold transition active:scale-95 ${
              form.estado === "recebido" ? "bg-blue-700 text-white" : "bg-blue-50 text-blue-700"
            }`}
          >
            Recebido
          </button>
          <button
            onClick={() => setForm({ ...form, estado: "agendado" })}
            className={`flex-1 rounded-xl py-2 text-xs font-semibold transition active:scale-95 ${
              form.estado === "agendado" ? "bg-orange-500 text-white" : "bg-orange-50 text-orange-700"
            }`}
          >
            Agendado
          </button>
        </div>

        <div className="space-y-3">
          <input
            type="text"
            placeholder="Nome do jogador"
            value={form.jogador}
            onChange={(e) => setForm({ ...form, jogador: e.target.value })}
            className="w-full rounded-xl border border-blue-100 bg-blue-50/50 px-3 py-2.5 text-base text-slate-700 outline-none focus:border-blue-400"
                style={{ fontSize: "16px" }}
          />
          <input
            type="text"
            placeholder="Clube"
            value={form.clube}
            onChange={(e) => setForm({ ...form, clube: e.target.value })}
            className="w-full rounded-xl border border-blue-100 bg-blue-50/50 px-3 py-2.5 text-base text-slate-700 outline-none focus:border-blue-400"
                style={{ fontSize: "16px" }}
          />
          <CampoValor
            value={form.valor}
            onChange={(v) => setForm({ ...form, valor: v })}
            placeholder="Valor"
          />
          <input
            type="date"
            value={form.data}
            onChange={(e) => setForm({ ...form, data: e.target.value })}
            className="w-full rounded-xl border border-blue-100 bg-blue-50/50 px-3 py-2.5 text-base text-slate-700 outline-none focus:border-blue-400"
                style={{ fontSize: "16px" }}
          />
          <button
            onClick={guardar}
            className="w-full rounded-xl bg-blue-700 text-white font-semibold py-3 transition active:scale-95"
          >
            Guardar
          </button>

          {!confirmarEliminar ? (
            <button
              onClick={() => setConfirmarEliminar(true)}
              className="w-full rounded-xl border border-red-200 text-red-600 font-semibold py-2.5 text-sm transition active:scale-95"
            >
              Eliminar transferência
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                onClick={() => setConfirmarEliminar(false)}
                className="flex-1 rounded-xl border border-slate-200 text-slate-500 font-semibold py-2.5 text-sm transition active:scale-95"
              >
                Cancelar
              </button>
              <button
                onClick={() => onEliminar(transferencia.id)}
                className="flex-1 rounded-xl bg-red-600 text-white font-semibold py-2.5 text-sm transition active:scale-95"
              >
                Confirmar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------- Barra de navegação ----------
function BottomNav({ tab, setTab }) {
  const itens = [
    { id: "inicio", label: "Início", Icon: Wallet },
    { id: "resumo", label: "Resumo", Icon: PieIcon },
    { id: "calendario", label: "Calendário", Icon: CalendarIcon },
  ];
  return (
    <div
      className="flex border-t border-blue-100 bg-white shrink-0"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {itens.map(({ id, label, Icon }) => {
        const ativo = tab === id;
        return (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex-1 flex flex-col items-center gap-1 py-3 transition active:scale-95 ${
              ativo ? "text-blue-700" : "text-slate-400"
            }`}
          >
            <Icon size={20} strokeWidth={ativo ? 2.5 : 2} />
            <span className={`text-xs ${ativo ? "font-semibold" : "font-normal"}`}>{label}</span>
          </button>
        );
      })}
    </div>
  );
}

// ---------- Tab Início ----------
function HomeTab({
  setTab,
  totalRecebido,
  totalAgendado,
  recebidas,
  agendadas,
  ultimas4,
  proximaTransferencia,
  atrasadas,
  hoje,
  marcarComoRecebido,
  abrirEdicao,
}) {
  const dadosGrafico = useMemo(() => agruparPorMes([...recebidas, ...agendadas]), [recebidas, agendadas]);
  const media = dadosGrafico.length
    ? dadosGrafico.reduce((s, d) => s + d.recebido + d.agendado, 0) / dadosGrafico.length
    : 0;

  const atrasada = atrasadas[0];
  const diasParaProxima = proximaTransferencia
    ? Math.round((new Date(proximaTransferencia.data + "T00:00:00") - hoje) / 86400000)
    : null;

  const ticket = proximaTransferencia || atrasada;
  const ticketAtrasado = !proximaTransferencia && atrasada;

  return (
    <div className="p-4 pb-4">
      <p className="text-lg font-bold text-slate-800">Bem-vindo, António</p>
      <p className="flex items-center gap-1.5 text-xs text-slate-400 mt-0.5 mb-3">
        <Briefcase size={13} /> Hoopticket Finance Control
      </p>

      <div className="rounded-3xl bg-gradient-to-br from-blue-600 to-blue-900 p-4 text-white shadow-lg mb-3">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2 text-blue-100">
            <Wallet size={16} />
            <span className="text-xs font-medium">{recebidas.length} transferências recebidas</span>
          </div>
          <button
            onClick={() => setTab("resumo")}
            className="text-xs font-semibold bg-white/15 border border-white/30 rounded-full px-3 py-1.5 transition active:scale-95"
          >
            Ver resumo
          </button>
        </div>
        <p className="text-xs uppercase tracking-widest text-blue-200 mb-1">Valor total recebido</p>
        <p className="text-3xl font-bold font-mono tabular-nums">{formatEUR(totalRecebido)}</p>
      </div>

      {atrasada && (
        <div className="rounded-2xl bg-red-50 border border-red-200 p-3 mb-3">
          <div className="flex items-start gap-2 text-red-700 mb-2">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <p className="text-xs leading-snug">
              A transferência de <strong>{atrasada.jogador}</strong> ({atrasada.clube}) estava agendada para{" "}
              {formatDataCurta(atrasada.data)} e ainda não foi marcada como recebida.
            </p>
          </div>
          <button
            onClick={() => marcarComoRecebido(atrasada.id)}
            className="w-full flex items-center justify-center gap-1.5 text-xs font-semibold bg-red-600 text-white rounded-xl py-2 transition active:scale-95"
          >
            <CheckCircle2 size={14} /> Marcar como recebido
          </button>
        </div>
      )}

      {proximaTransferencia && diasParaProxima <= 3 && (
        <div className="rounded-2xl bg-orange-50 border border-orange-200 p-3 mb-3">
          <div className="flex items-start gap-2 text-orange-700 mb-2">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <p className="text-xs leading-snug">
              Faltam <strong>{diasParaProxima} dia{diasParaProxima === 1 ? "" : "s"}</strong> para receberes de{" "}
              {proximaTransferencia.jogador} ({proximaTransferencia.clube}).
            </p>
          </div>
          <button
            onClick={() => marcarComoRecebido(proximaTransferencia.id)}
            className="w-full flex items-center justify-center gap-1.5 text-xs font-semibold bg-orange-500 text-white rounded-xl py-2 transition active:scale-95"
          >
            <CheckCircle2 size={14} /> Já recebi
          </button>
        </div>
      )}

      <p className="text-sm font-semibold text-slate-500 mb-2">Últimas transferências</p>

      <div className="flex gap-2 mb-4">
        <div className="flex-1 grid grid-cols-2 grid-rows-2 gap-2">
          {ultimas4.map((t) => (
            <button
              key={t.id}
              onClick={() => abrirEdicao(t)}
              className="rounded-2xl bg-blue-50 border border-blue-100 p-2.5 flex flex-col justify-center text-left transition active:scale-95"
            >
              <p className="font-mono font-bold text-blue-900 text-sm leading-tight">{formatEUR(t.valor)}</p>
              <p className="text-xs text-blue-700 font-medium truncate">{t.clube}</p>
              <p className="text-xs text-slate-400 truncate">{t.jogador}</p>
            </button>
          ))}
        </div>

        <div
          className={`w-20 rounded-3xl border-2 border-dashed flex flex-col items-center justify-center gap-2 py-3 px-1 text-center ${
            ticketAtrasado ? "border-red-300 bg-red-50/50" : "border-blue-300 bg-blue-50/50"
          }`}
        >
          <CalendarClock size={20} className={ticketAtrasado ? "text-red-600" : "text-blue-600"} />
          <p className={`text-xs leading-tight font-semibold ${ticketAtrasado ? "text-red-700" : "text-blue-700"}`}>
            {ticketAtrasado ? "Em atraso" : "Próxima transferência"}
          </p>
          {ticket ? (
            <p className={`text-xs font-mono font-bold ${ticketAtrasado ? "text-red-900" : "text-blue-900"}`}>
              {formatDataCurta(ticket.data)}
            </p>
          ) : (
            <p className="text-xs text-slate-400">—</p>
          )}
        </div>
      </div>

      <div className="flex items-baseline justify-between mb-1">
        <p className="text-sm font-semibold text-slate-500">Evolução mensal · total</p>
      </div>
      <p className="text-xs text-slate-400 uppercase tracking-wide mb-0.5">Média mensal</p>
      <p className="text-lg font-mono font-bold text-blue-900 mb-2">{formatEUR(media)}</p>
      <div className="flex items-center gap-4 mb-3 text-xs text-slate-500">
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-blue-700" /> Recebido</span>
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-orange-500" /> Agendado</span>
      </div>

      {dadosGrafico.length > 0 ? (
        <div className="-mx-4 px-2" style={{ height: 130 }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dadosGrafico} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="corRecebido" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#1D4ED8" stopOpacity={0.5} />
                  <stop offset="95%" stopColor="#1D4ED8" stopOpacity={0.05} />
                </linearGradient>
                <linearGradient id="corAgendado" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#F97316" stopOpacity={0.5} />
                  <stop offset="95%" stopColor="#F97316" stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
              <XAxis dataKey="mes" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#94A3B8" }} />
              <YAxis hide />
              <Tooltip formatter={(v) => formatEUR(v)} />
              <Area type="monotone" dataKey="recebido" stackId="1" stroke="#1D4ED8" strokeWidth={2} fill="url(#corRecebido)" />
              <Area type="monotone" dataKey="agendado" stackId="1" stroke="#F97316" strokeWidth={2} fill="url(#corAgendado)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="text-sm text-slate-400">Ainda sem dados suficientes para o gráfico.</p>
      )}
    </div>
  );
}

// ---------- Tab Resumo (roda) ----------
function ResumoTab({ recebidas, totalRecebido, abrirEdicao }) {
  const maiores6 = [...recebidas].sort((a, b) => b.valor - a.valor).slice(0, 6);
  const dadosRosca = maiores6.map((t, i) => ({ ...t, cor: CORES_ROSCA[i % CORES_ROSCA.length] }));

  return (
    <div className="p-4 h-full flex flex-col overflow-hidden">
      <p className="text-lg font-bold text-slate-800 mb-2">Resumo de valores</p>

      <div className="flex items-center justify-center shrink-0">
        <div className="relative flex items-center justify-center" style={{ height: 220 }}>
          <PieChart width={220} height={220}>
            <Pie
              data={dadosRosca}
              dataKey="valor"
              nameKey="jogador"
              innerRadius={64}
              outerRadius={98}
              paddingAngle={2}
              onClick={(entry) => abrirEdicao(entry)}
              cursor="pointer"
            >
              {dadosRosca.map((entry) => (
                <Cell key={entry.id} fill={entry.cor} stroke="#ffffff" strokeWidth={2} />
              ))}
            </Pie>
          </PieChart>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <p className="text-xs text-slate-400 uppercase tracking-wide">Total</p>
            <p className="text-xl font-mono font-bold text-blue-900">{formatEUR(totalRecebido)}</p>
          </div>
        </div>
      </div>

      <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-1.5 mt-1 shrink-0">Maiores transferências</p>
      <div className="space-y-1.5 mb-2 overflow-y-auto no-scrollbar">
        {dadosRosca.map((t) => (
          <button
            key={t.id}
            onClick={() => abrirEdicao(t)}
            className="w-full flex items-center gap-3 rounded-2xl border border-blue-50 bg-blue-50/40 p-2.5 transition active:scale-95"
          >
            <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: t.cor }} />
            <span className="flex-1 text-left text-sm font-medium text-slate-700 truncate">{t.jogador}</span>
            <span className="text-sm font-mono font-bold text-blue-900">{formatEUR(t.valor)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------- Tab Calendário ----------
function CalendarioTab({ transferencias, setTransferencias, hoje, marcarComoRecebido, abrirEdicao }) {
  // Formula: o mês inicial do calendário é sempre derivado do dia real de
  // hoje (ano/mês de "hoje"), por isso abre sempre no mês atual.
  const [mesAtual, setMesAtual] = useState(new Date(hoje.getFullYear(), hoje.getMonth(), 1));
  const [diaSelecionado, setDiaSelecionado] = useState(null);
  const [modalAberto, setModalAberto] = useState(false);
  const [novo, setNovo] = useState({ jogador: "", clube: "", valor: "", data: "" });

  const ano = mesAtual.getFullYear();
  const mes = mesAtual.getMonth();
  const primeiroDiaSemana = new Date(ano, mes, 1).getDay();
  const totalDias = new Date(ano, mes + 1, 0).getDate();
  const ehMesAtual = ano === hoje.getFullYear() && mes === hoje.getMonth();

  const transferenciasPorDia = useMemo(() => {
    const mapa = {};
    transferencias.forEach((t) => {
      const d = new Date(t.data + "T00:00:00");
      if (d.getFullYear() === ano && d.getMonth() === mes) {
        const dia = d.getDate();
        if (!mapa[dia]) mapa[dia] = [];
        mapa[dia].push(t);
      }
    });
    return mapa;
  }, [transferencias, ano, mes]);

  // Bolha-resumo: soma tudo o que já foi recebido, o que ainda está agendado
  // e o que está em atraso, só para o mês que está a ser apresentado.
  const resumoMes = useMemo(() => {
    let recebido = 0, agendado = 0, atrasado = 0;
    Object.values(transferenciasPorDia).flat().forEach((t) => {
      const d = new Date(t.data + "T00:00:00");
      if (t.estado === "recebido") recebido += t.valor;
      else if (d < hoje) atrasado += t.valor;
      else agendado += t.valor;
    });
    return { recebido, agendado, atrasado };
  }, [transferenciasPorDia, hoje]);

  const pendentes = useMemo(
    () => transferencias.filter((t) => t.estado === "agendado").sort((a, b) => new Date(a.data) - new Date(b.data)),
    [transferencias]
  );

  const celulas = [];
  for (let i = 0; i < primeiroDiaSemana; i++) celulas.push(null);
  for (let d = 1; d <= totalDias; d++) celulas.push(d);

  const mudarMes = (delta) => {
    setMesAtual(new Date(ano, mes + delta, 1));
    setDiaSelecionado(null);
  };

  const guardarAgendamento = () => {
    if (!novo.jogador || !novo.clube || !novo.valor || !novo.data) return;
    setTransferencias((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        jogador: novo.jogador,
        clube: novo.clube,
        valor: Number(novo.valor),
        data: novo.data,
        estado: "agendado",
      },
    ]);
    setNovo({ jogador: "", clube: "", valor: "", data: "" });
    setModalAberto(false);
  };

  return (
    <div className="p-4 pb-24">
      <p className="text-lg font-bold text-slate-800 mb-2">Calendário</p>

      <div className="flex items-center justify-between mb-2">
        <button onClick={() => mudarMes(-1)} className="p-2 rounded-full bg-blue-50 text-blue-700 transition active:scale-95">
          <ChevronLeft size={18} />
        </button>
        <p className="font-semibold text-slate-700">
          {NOMES_MES[mes]} {ano}
        </p>
        <button onClick={() => mudarMes(1)} className="p-2 rounded-full bg-blue-50 text-blue-700 transition active:scale-95">
          <ChevronRight size={18} />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-y-1 text-center mb-1">
        {DIAS_SEMANA.map((d, i) => (
          <p key={i} className="text-xs font-semibold text-slate-400">{d}</p>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-y-1 text-center">
        {celulas.map((dia, i) => {
          if (!dia) return <div key={i} />;
          const eventos = transferenciasPorDia[dia];
          const temRecebido = eventos?.some((e) => e.estado === "recebido");
          const temAgendado = eventos?.some((e) => e.estado === "agendado" && new Date(e.data + "T00:00:00") >= hoje);
          const temAtrasado = eventos?.some((e) => e.estado === "agendado" && new Date(e.data + "T00:00:00") < hoje);
          const isHoje = ehMesAtual && dia === hoje.getDate();

          let cor = "text-slate-700";
          if (temAtrasado) cor = "bg-red-500 text-white";
          else if (temAgendado) cor = "bg-orange-500 text-white";
          else if (temRecebido) cor = "bg-blue-700 text-white";

          return (
            <button key={i} onClick={() => eventos && setDiaSelecionado(dia)} className="flex items-center justify-center">
              <span
                className={`w-7 h-7 flex items-center justify-center rounded-full text-xs transition active:scale-95 ${cor} ${
                  isHoje ? "ring-2 ring-offset-1 ring-blue-400" : ""
                }`}
              >
                {dia}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-3 mt-2 text-xs text-slate-500 flex-wrap">
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-blue-700" /> Recebida</span>
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-orange-500" /> Agendada</span>
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Em atraso</span>
      </div>

      <div className="grid grid-cols-2 gap-2 mt-3">
        <div className="rounded-2xl bg-blue-50 border border-blue-100 p-2.5">
          <p className="text-xs text-blue-600 font-semibold mb-0.5">Recebido em {NOMES_MES[mes]}</p>
          <p className="font-mono font-bold text-blue-900 text-sm">{formatEUR(resumoMes.recebido)}</p>
        </div>
        <div className="rounded-2xl bg-orange-50 border border-orange-100 p-2.5">
          <p className="text-xs text-orange-600 font-semibold mb-0.5">A receber em {NOMES_MES[mes]}</p>
          <p className="font-mono font-bold text-orange-700 text-sm">{formatEUR(resumoMes.agendado)}</p>
        </div>
        {resumoMes.atrasado > 0 && (
          <div className="rounded-2xl bg-red-50 border border-red-100 p-2.5 col-span-2">
            <p className="text-xs text-red-600 font-semibold mb-0.5">Em atraso em {NOMES_MES[mes]}</p>
            <p className="font-mono font-bold text-red-700 text-sm">{formatEUR(resumoMes.atrasado)}</p>
          </div>
        )}
      </div>

      {diaSelecionado && transferenciasPorDia[diaSelecionado] && (
        <div
          className="fixed inset-0 bg-black/40 flex items-center justify-center p-6 z-50"
          onClick={() => setDiaSelecionado(null)}
        >
          <div
            className="w-full max-w-xs bg-white rounded-3xl p-5 shadow-xl relative space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setDiaSelecionado(null)}
              className="absolute top-4 right-4 text-slate-400 transition active:scale-95"
            >
              <X size={20} />
            </button>
            <p className="text-sm font-bold text-slate-800">
              {diaSelecionado} de {NOMES_MES[mes]}
            </p>
            {transferenciasPorDia[diaSelecionado].map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setDiaSelecionado(null);
                  abrirEdicao(t);
                }}
                className="w-full flex justify-between items-center text-sm gap-2 rounded-2xl bg-blue-50 border border-blue-100 p-3 text-left transition active:scale-95"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-700 truncate">{t.jogador}</p>
                  <p className="text-xs text-slate-400 truncate">{t.clube}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono font-bold text-blue-900">{formatEUR(t.valor)}</span>
                  {t.estado === "agendado" && (
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        marcarComoRecebido(t.id);
                      }}
                      className="p-1.5 rounded-full bg-blue-700 text-white transition active:scale-95"
                      title="Marcar como recebido"
                    >
                      <CheckCircle2 size={14} />
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="text-sm font-semibold text-slate-500 mt-3 mb-2">Transferências agendadas</p>
      {pendentes.length === 0 && <p className="text-sm text-slate-400">Sem transferências agendadas.</p>}
      <div className="grid grid-cols-2 grid-rows-2 gap-2">
        {pendentes.slice(0, 4).map((t) => {
          const atrasada = new Date(t.data + "T00:00:00") < hoje;
          return (
            <button
              key={t.id}
              onClick={() => abrirEdicao(t)}
              className={`rounded-2xl border p-2 flex flex-col gap-0.5 text-left transition active:scale-95 ${
                atrasada ? "bg-red-50 border-red-100" : "bg-orange-50 border-orange-100"
              }`}
            >
              <div className="flex items-start justify-between gap-1">
                <p className="text-xs font-semibold text-slate-700 truncate">{t.jogador}</p>
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    marcarComoRecebido(t.id);
                  }}
                  className={`p-1 rounded-full text-white shrink-0 transition active:scale-95 ${
                    atrasada ? "bg-red-600" : "bg-orange-500"
                  }`}
                  title="Marcar como recebido"
                >
                  <CheckCircle2 size={12} />
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate">
                {t.clube} · {formatDataCurta(t.data)}
              </p>
              <span className={`text-xs font-mono font-bold ${atrasada ? "text-red-700" : "text-orange-700"}`}>
                {formatEUR(t.valor)}
              </span>
            </button>
          );
        })}
      </div>
      {pendentes.length > 4 && (
        <p className="text-xs text-slate-400 mt-2">+{pendentes.length - 4} mais agendadas</p>
      )}

      <button
        onClick={() => setModalAberto(true)}
        className="fixed left-4 right-4 rounded-2xl bg-blue-700 text-white font-semibold py-3 flex items-center justify-center gap-2 shadow-lg transition active:scale-95"
        style={{ bottom: "calc(72px + env(safe-area-inset-bottom))" }}
      >
        <Plus size={18} /> Agendar transferência
      </button>

      {modalAberto && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-6 z-50" onClick={() => setModalAberto(false)}>
          <div className="w-full max-w-xs bg-white rounded-3xl p-6 shadow-xl relative" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setModalAberto(false)} className="absolute top-4 right-4 text-slate-400 transition active:scale-95">
              <X size={20} />
            </button>
            <p className="text-lg font-bold text-slate-800 mb-4">Agendar transferência</p>
            <div className="space-y-3">
              <input
                type="text"
                placeholder="Nome do jogador"
                value={novo.jogador}
                onChange={(e) => setNovo({ ...novo, jogador: e.target.value })}
                className="w-full rounded-xl border border-blue-100 bg-blue-50/50 px-3 py-2.5 text-base text-slate-700 outline-none focus:border-blue-400"
                style={{ fontSize: "16px" }}
              />
              <input
                type="text"
                placeholder="Clube"
                value={novo.clube}
                onChange={(e) => setNovo({ ...novo, clube: e.target.value })}
                className="w-full rounded-xl border border-blue-100 bg-blue-50/50 px-3 py-2.5 text-base text-slate-700 outline-none focus:border-blue-400"
                style={{ fontSize: "16px" }}
              />
              <CampoValor
                value={novo.valor}
                onChange={(v) => setNovo({ ...novo, valor: v })}
                placeholder="Valor"
              />
              <input
                type="date"
                value={novo.data}
                onChange={(e) => setNovo({ ...novo, data: e.target.value })}
                className="w-full rounded-xl border border-blue-100 bg-blue-50/50 px-3 py-2.5 text-base text-slate-700 outline-none focus:border-blue-400"
                style={{ fontSize: "16px" }}
              />
              <button
                onClick={guardarAgendamento}
                className="w-full rounded-xl bg-blue-700 text-white font-semibold py-3 transition active:scale-95"
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
