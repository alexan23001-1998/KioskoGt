import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  DollarSign,
  Download,
  Lock,
  Plus,
  Printer,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  formatQuetzales,
  formatShortDate,
  type CashClosing,
  type ClosingPeriodType,
  type ExpenseCategory,
  type Order,
  type Product,
  type Stall,
  type StallExpense,
} from '../../types/kiosko';
import {
  createCashClosing,
  createStallExpense,
  deleteCashClosing,
  deleteStallExpense,
} from '../../services/kioskoService';
import { downloadCsvFile, printTableReport } from '../../utils/exportReports';

interface CashAndProfitTabProps {
  stall: Stall;
  ownerId: string;
  isOwnerMode: boolean;
  allowMonthlyClosing: boolean;
  operatorName: string;
  operatorRole: string;
  orders: Order[];
  products: Product[];
  closings: CashClosing[];
  expenses: StallExpense[];
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
  onAuditEvent?: (action: string, summary: string) => void;
}

const PERIOD_LABELS: Record<ClosingPeriodType, string> = {
  daily: 'Diario',
  biweekly: 'Quincenal',
  monthly: 'Mensual',
};

const EXPENSE_LABELS: Record<ExpenseCategory, string> = {
  mercaderia: 'Compra de mercadería',
  personal: 'Sueldos / personal',
  operacion: 'Empaques / envíos / operación',
  otro: 'Otro gasto',
};

export const CashAndProfitTab: React.FC<CashAndProfitTabProps> = ({
  stall,
  ownerId,
  isOwnerMode,
  allowMonthlyClosing,
  operatorName,
  operatorRole,
  orders,
  products,
  closings,
  expenses,
  onFeedback,
  onError,
  onAuditEvent,
}) => {
  // Cash closing form state
  const [periodType, setPeriodType] = useState<ClosingPeriodType>('daily');
  const [openingCash, setOpeningCash] = useState('0');
  const [walkInSales, setWalkInSales] = useState('0');
  const [countedCash, setCountedCash] = useState('0');
  const [closingNotes, setClosingNotes] = useState('');
  const [savingClosing, setSavingClosing] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | ClosingPeriodType>('all');

  // Expense form state (Owner mode)
  const [expConcept, setExpConcept] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('mercaderia');
  const [expAmount, setExpAmount] = useState('');
  const [savingExpense, setSavingExpense] = useState(false);

  // Month selector for P&L (YYYY-MM)
  const currentMonthKey = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }, []);
  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey);

  // Compute period window for cash closing
  const periodStats = useMemo(() => {
    const now = new Date();
    let startMs = 0;
    let label = '';

    if (periodType === 'daily') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      startMs = start.getTime();
      label = start.toLocaleDateString('es-GT', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } else if (periodType === 'biweekly') {
      const isFirstHalf = now.getDate() <= 15;
      const start = new Date(
        now.getFullYear(),
        now.getMonth(),
        isFirstHalf ? 1 : 16
      );
      startMs = start.getTime();
      const monthName = start.toLocaleDateString('es-GT', {
        month: 'short',
        year: 'numeric',
      });
      label = `${isFirstHalf ? '1ª' : '2ª'} Quincena ${monthName}`;
    } else {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      startMs = start.getTime();
      label = start.toLocaleDateString('es-GT', {
        month: 'long',
        year: 'numeric',
      });
    }

    const periodOrders = orders.filter(
      (o) =>
        o.status !== 'cancelada' && (o.createdAt?.toMillis() || 0) >= startMs
    );
    const appSales = periodOrders.reduce((sum, o) => sum + o.total, 0);

    const periodExpenses = expenses.filter(
      (ex) => (ex.expenseDate?.toMillis() || 0) >= startMs
    );
    const expensesSum = periodExpenses.reduce((sum, ex) => sum + ex.amount, 0);

    return {
      label,
      ordersCount: periodOrders.length,
      appSales: Number(appSales.toFixed(2)),
      expensesSum: Number(expensesSum.toFixed(2)),
    };
  }, [periodType, orders, expenses]);

  const [manualExpenses, setManualExpenses] = useState('0');
  useEffect(() => {
    setManualExpenses(String(periodStats.expensesSum));
  }, [periodStats.expensesSum]);

  const openingNum = Math.max(0, Number(openingCash) || 0);
  const walkInNum = Math.max(0, Number(walkInSales) || 0);
  const expensesNum = Math.max(0, Number(manualExpenses) || 0);
  const countedNum = Math.max(0, Number(countedCash) || 0);
  const totalSalesPreview = periodStats.appSales + walkInNum;
  const expectedCashPreview = openingNum + totalSalesPreview - expensesNum;
  const differencePreview = countedNum - expectedCashPreview;

  // Monthly Profit & Loss (Owner only)
  const monthlyPnL = useMemo(() => {
    const [yearStr, monthStr] = selectedMonth.split('-');
    const year = Number(yearStr) || new Date().getFullYear();
    const monthIdx = (Number(monthStr) || 1) - 1;
    const startMs = new Date(year, monthIdx, 1).getTime();
    const endMs = new Date(year, monthIdx + 1, 1).getTime();

    const productCostMap = new Map<string, number>();
    products.forEach((p) => {
      if (p.costPrice && p.costPrice > 0) {
        productCostMap.set(p.id, p.costPrice);
      }
    });

    const monthOrders = orders.filter((o) => {
      if (o.status === 'cancelada') return false;
      const ms = o.createdAt?.toMillis() || 0;
      return ms >= startMs && ms < endMs;
    });

    const appRevenue = monthOrders.reduce((sum, o) => sum + o.total, 0);
    let estimatedCogs = 0;
    monthOrders.forEach((o) => {
      o.items.forEach((item) => {
        const unitCost = productCostMap.get(item.productId) || 0;
        estimatedCogs += unitCost * item.quantity;
      });
    });

    const monthClosings = closings.filter((c) => {
      const ms = c.createdAt?.toMillis() || 0;
      return ms >= startMs && ms < endMs;
    });
    // Include daily walk-in sales (or biweekly if no daily) without double-counting
    const dailyWalkIn = monthClosings
      .filter((c) => c.periodType === 'daily')
      .reduce((sum, c) => sum + c.walkInSales, 0);
    const nonDailyWalkIn =
      dailyWalkIn > 0
        ? 0
        : monthClosings.reduce((sum, c) => sum + c.walkInSales, 0);
    const walkInRevenue = dailyWalkIn + nonDailyWalkIn;

    const monthExpensesList = expenses.filter((ex) => {
      const ms = ex.expenseDate?.toMillis() || 0;
      return ms >= startMs && ms < endMs;
    });
    const operationalExpenses = monthExpensesList.reduce(
      (sum, ex) => sum + ex.amount,
      0
    );

    const stallRent = stall.rentExempt
      ? 0
      : stall.monthlyFee > 0
        ? stall.monthlyFee
        : 300;
    const totalRevenue = appRevenue + walkInRevenue;
    const totalCosts = estimatedCogs + operationalExpenses + stallRent;
    const netProfit = totalRevenue - totalCosts;
    const profitMargin =
      totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;

    return {
      ordersCount: monthOrders.length,
      appRevenue,
      walkInRevenue,
      totalRevenue,
      estimatedCogs,
      operationalExpenses,
      stallRent,
      totalCosts,
      netProfit,
      profitMargin,
      monthExpensesList,
    };
  }, [selectedMonth, orders, products, closings, expenses, stall.monthlyFee, stall.rentExempt]);

  const handleSaveClosing = async (e: React.FormEvent) => {
    e.preventDefault();
    onError('');
    setSavingClosing(true);
    try {
      await createCashClosing({
        stallId: stall.id,
        ownerId,
        periodType,
        periodLabel: periodStats.label,
        openingCash: openingNum,
        appSales: periodStats.appSales,
        walkInSales: walkInNum,
        expensesTotal: expensesNum,
        countedCash: countedNum,
        ordersCount: periodStats.ordersCount,
        closedByName: operatorName,
        closedByRole: operatorRole,
        notes: closingNotes,
      });
      onAuditEvent?.(
        'cierre_caja',
        `Registró cierre ${PERIOD_LABELS[periodType].toLowerCase()} (${periodStats.label}) · Contado: ${formatQuetzales(countedNum)}`
      );
      setWalkInSales('0');
      setCountedCash('0');
      setClosingNotes('');
      onFeedback(
        `Cierre de caja ${PERIOD_LABELS[periodType].toLowerCase()} guardado correctamente.`
      );
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'No se pudo registrar el cierre de caja.'
      );
    } finally {
      setSavingClosing(false);
    }
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    onError('');
    const amt = Number(expAmount);
    if (expConcept.trim().length < 2 || !(amt > 0)) {
      onError('Ingresa concepto y monto válido del gasto.');
      return;
    }
    setSavingExpense(true);
    try {
      await createStallExpense({
        stallId: stall.id,
        ownerId,
        concept: expConcept,
        category: expCategory,
        amount: amt,
      });
      onAuditEvent?.(
        'gasto_registrado',
        `Registró gasto "${expConcept.trim()}" por ${formatQuetzales(amt)} (${EXPENSE_LABELS[expCategory]})`
      );
      setExpConcept('');
      setExpAmount('');
      onFeedback('Gasto registrado para el control de rentabilidad mensual.');
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'No se pudo guardar el gasto.'
      );
    } finally {
      setSavingExpense(false);
    }
  };

  const visibleClosings = useMemo(
    () =>
      historyFilter === 'all'
        ? closings
        : closings.filter((c) => c.periodType === historyFilter),
    [closings, historyFilter]
  );

  const inputClass =
    'w-full min-h-[42px] rounded-xl border border-[#124E3F]/15 bg-[#F8FAF8] px-3 text-sm font-medium text-[#111815] focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition';

  return (
    <div className="space-y-6">
      {/* OWNER EXCLUSIVE: Monthly Profit & Loss (Rentability vs Stall Rent) */}
      {isOwnerMode && (
        <div className="rounded-3xl border border-[#124E3F]/15 bg-white p-5 sm:p-6 space-y-5 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#124E3F] text-[#FCD34D] flex items-center justify-center shrink-0">
                <DollarSign className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-display text-lg sm:text-xl font-extrabold text-[#111815]">
                  Ganancias, Pérdidas y Rentabilidad del Alquiler
                </h3>
                <p className="text-xs text-[#111815]/65">
                  Compara tus ingresos totales contra costos, gastos y la renta mensual de tu casilla.
                </p>
                <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg bg-[#E6F2EC] px-2.5 py-1 text-[11px] font-semibold text-[#124E3F]">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  Privado: solo tú como dueño puedes ver tus ingresos, costos, gastos y cierres de caja.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="min-h-[40px] rounded-xl border border-[#124E3F]/20 bg-[#F8FAF8] px-3 text-xs font-mono-num font-bold text-[#111815]"
              />
              <button
                type="button"
                onClick={() =>
                  downloadCsvFile(
                    `rentabilidad-${selectedMonth}-casilla-${stall.stallNumber}`,
                    [
                      { header: 'Fecha', value: (e) => formatShortDate(e.expenseDate) },
                      { header: 'Concepto', value: (e) => e.concept },
                      { header: 'Categoría', value: (e) => EXPENSE_LABELS[e.category] },
                      { header: 'Monto (Q)', value: (e) => e.amount.toFixed(2) },
                    ],
                    monthlyPnL.monthExpensesList
                  )
                }
                className="min-h-[40px] px-3 rounded-xl border border-[#124E3F]/20 bg-white text-[#124E3F] text-xs font-bold inline-flex items-center gap-1 hover:bg-[#E6F2EC] cursor-pointer"
                title="Exportar gastos CSV"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  printTableReport({
                    title: `Rentabilidad Mensual (${selectedMonth})`,
                    subtitle: `${stall.businessName || `Casilla #${stall.stallNumber}`}`,
                    kpis: [
                      { label: 'Ingresos', value: formatQuetzales(monthlyPnL.totalRevenue) },
                      { label: 'Gastos registrados', value: formatQuetzales(monthlyPnL.operationalExpenses) },
                      { label: 'Renta casilla', value: formatQuetzales(stall.monthlyFee || 0) },
                      { label: 'Utilidad neta', value: formatQuetzales(monthlyPnL.netProfit) },
                    ],
                    columns: [
                      { header: 'Fecha', value: (e) => formatShortDate(e.expenseDate) },
                      { header: 'Concepto', value: (e) => e.concept },
                      { header: 'Categoría', value: (e) => EXPENSE_LABELS[e.category] },
                      { header: 'Monto', align: 'right', value: (e) => formatQuetzales(e.amount) },
                    ],
                    rows: monthlyPnL.monthExpensesList,
                  })
                }
                className="min-h-[40px] px-3 rounded-xl bg-[#124E3F] text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-[#0C3A2E] cursor-pointer"
                title="Imprimir o guardar PDF"
              >
                <Printer className="w-3.5 h-3.5" />
                PDF
              </button>
            </div>
          </div>

          {/* P&L KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-[#124E3F]/10 bg-[#F8FAF8] p-4">
              <p className="text-xs font-semibold text-[#124E3F]">
                Ingresos del mes
              </p>
              <p className="font-mono-num text-xl font-extrabold text-[#111815] mt-1">
                {formatQuetzales(monthlyPnL.totalRevenue)}
              </p>
              <p className="text-[11px] text-[#111815]/60 mt-0.5 font-mono-num">
                App: {formatQuetzales(monthlyPnL.appRevenue)} · Local:{' '}
                {formatQuetzales(monthlyPnL.walkInRevenue)}
              </p>
            </div>

            <div className="rounded-2xl border border-[#124E3F]/10 bg-[#F8FAF8] p-4">
              <p className="text-xs font-semibold text-[#124E3F]">
                Alquiler + Gastos + Costos
              </p>
              <p className="font-mono-num text-xl font-extrabold text-[#111815] mt-1">
                {formatQuetzales(monthlyPnL.totalCosts)}
              </p>
              <p className="text-[11px] text-[#111815]/60 mt-0.5 font-mono-num">
                Renta: {formatQuetzales(monthlyPnL.stallRent)} · Gastos:{' '}
                {formatQuetzales(monthlyPnL.operationalExpenses)}
              </p>
            </div>

            <div
              className={`rounded-2xl border p-4 col-span-2 ${
                monthlyPnL.netProfit >= 0
                  ? 'border-emerald-200 bg-emerald-50/75 text-emerald-950'
                  : 'border-red-200 bg-red-50/80 text-red-950'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold flex items-center gap-1.5">
                  {monthlyPnL.netProfit >= 0 ? (
                    <TrendingUp className="w-4 h-4 text-emerald-700" />
                  ) : (
                    <TrendingDown className="w-4 h-4 text-red-700" />
                  )}
                  <span>
                    {monthlyPnL.netProfit >= 0
                      ? 'Ganancia neta del mes (Rentable)'
                      : 'Pérdida neta del mes'}
                  </span>
                </p>
                <span className="font-mono-num text-xs font-bold">
                  Margen: {monthlyPnL.profitMargin.toFixed(1)}%
                </span>
              </div>
              <p className="font-mono-num text-2xl font-extrabold mt-1">
                {monthlyPnL.netProfit >= 0 ? '+' : ''}
                {formatQuetzales(monthlyPnL.netProfit)}
              </p>
              <p className="text-xs opacity-85 mt-1">
                {monthlyPnL.netProfit >= 0
                  ? `Tu casilla cubrió el alquiler mensual de ${formatQuetzales(
                      monthlyPnL.stallRent
                    )} y generó ganancia real.`
                  : `Faltan ${formatQuetzales(
                      Math.abs(monthlyPnL.netProfit)
                    )} en ventas netas para cubrir la renta y gastos de este mes.`}
              </p>
            </div>
          </div>

          {/* Quick Expense Logger */}
          <div className="border-t border-[#124E3F]/10 pt-4 space-y-3">
            <h4 className="font-display text-sm font-extrabold text-[#111815]">
              Registrar gasto o compra de mercadería del local
            </h4>
            <form
              onSubmit={handleSaveExpense}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2.5"
            >
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={expConcept}
                onChange={(e) => setExpConcept(e.target.value)}
                placeholder="Ej. Compra de refrescos, bolsas, pago repartidor"
                className={`${inputClass} sm:col-span-5`}
              />
              <select
                value={expCategory}
                onChange={(e) =>
                  setExpCategory(e.target.value as ExpenseCategory)
                }
                className={`${inputClass} sm:col-span-3`}
              >
                {(Object.keys(EXPENSE_LABELS) as ExpenseCategory[]).map(
                  (cat) => (
                    <option key={cat} value={cat}>
                      {EXPENSE_LABELS[cat]}
                    </option>
                  )
                )}
              </select>
              <input
                type="number"
                step="0.01"
                min="0.5"
                required
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                placeholder="Monto (Q)"
                className={`${inputClass} font-mono-num font-bold sm:col-span-2`}
              />
              <button
                type="submit"
                disabled={savingExpense}
                className="min-h-[42px] rounded-xl bg-[#124E3F] text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-[#0C3A2E] transition cursor-pointer sm:col-span-2"
              >
                <Plus className="w-4 h-4" />
                <span>{savingExpense ? '...' : 'Agregar'}</span>
              </button>
            </form>

            {monthlyPnL.monthExpensesList.length > 0 && (
              <div className="divide-y divide-[#124E3F]/8 border border-[#124E3F]/10 rounded-2xl overflow-hidden max-h-56 overflow-y-auto">
                {monthlyPnL.monthExpensesList.map((ex) => (
                  <div
                    key={ex.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[#F8FAF8]/60 text-xs"
                  >
                    <div>
                      <span className="font-bold text-[#111815]">
                        {ex.concept}
                      </span>{' '}
                      <span className="text-[#111815]/60">
                        · {EXPENSE_LABELS[ex.category]} ·{' '}
                        {formatShortDate(ex.expenseDate)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-num font-bold text-red-700">
                        -{formatQuetzales(ex.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onAuditEvent?.(
                            'gasto_eliminado',
                            `Eliminó gasto "${ex.concept}" (${formatQuetzales(ex.amount)})`
                          );
                          void deleteStallExpense(stall.id, ex.id);
                        }}
                        className="p-1.5 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer"
                        aria-label="Eliminar gasto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Cash Closings (Daily, Biweekly, Monthly) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={handleSaveClosing}
          className="lg:col-span-5 rounded-3xl border border-[#124E3F]/10 bg-white p-5 space-y-3.5 h-fit shadow-xs"
        >
          <div className="flex items-center gap-2">
            <Calculator className="w-5 h-5 text-[#124E3F]" />
            <h3 className="font-display text-lg font-extrabold text-[#111815]">
              Cierre de Caja
            </h3>
          </div>

          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#E6F2EC]/80 border border-[#124E3F]/10">
            {(['daily', 'biweekly', 'monthly'] as ClosingPeriodType[]).map(
              (pt) => {
                const disabled = !allowMonthlyClosing && pt !== 'daily';
                return (
                  <button
                    key={pt}
                    type="button"
                    disabled={disabled}
                    onClick={() => setPeriodType(pt)}
                    className={`min-h-[38px] rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-40 ${
                      periodType === pt
                        ? 'bg-[#124E3F] text-[#FCD34D] shadow-xs'
                        : 'text-[#111815]/75 hover:bg-white/70'
                    }`}
                  >
                    {PERIOD_LABELS[pt]}
                  </button>
                );
              }
            )}
          </div>

          <div className="rounded-xl bg-[#F4F7F4] border border-[#124E3F]/10 p-3 text-xs space-y-1">
            <p className="font-bold text-[#124E3F]">
              Período: {periodStats.label}
            </p>
            <p className="font-mono-num text-[#111815]/80">
              Ventas app ({periodStats.ordersCount} órdenes):{' '}
              <strong>{formatQuetzales(periodStats.appSales)}</strong>
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                Caja inicial (Q)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={openingCash}
                onChange={(e) => setOpeningCash(e.target.value)}
                className={`${inputClass} font-mono-num font-bold`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                Ventas mostrador (Q)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={walkInSales}
                onChange={(e) => setWalkInSales(e.target.value)}
                className={`${inputClass} font-mono-num font-bold`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                Gastos del período (Q)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={manualExpenses}
                onChange={(e) => setManualExpenses(e.target.value)}
                className={`${inputClass} font-mono-num font-bold`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                Efectivo contado (Q) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={countedCash}
                onChange={(e) => setCountedCash(e.target.value)}
                className={`${inputClass} font-mono-num font-bold`}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#124E3F] mb-1">
              Notas del cierre
            </label>
            <input
              type="text"
              maxLength={300}
              value={closingNotes}
              onChange={(e) => setClosingNotes(e.target.value)}
              placeholder="Ej. Todo cuadrado, cambio entregado..."
              className={inputClass}
            />
          </div>

          <div className="rounded-xl border border-[#124E3F]/12 bg-[#F8FAF8] p-3 text-xs space-y-1 font-mono-num">
            <div className="flex justify-between">
              <span>Ventas totales:</span>
              <strong>{formatQuetzales(totalSalesPreview)}</strong>
            </div>
            <div className="flex justify-between">
              <span>Efectivo esperado:</span>
              <strong>{formatQuetzales(expectedCashPreview)}</strong>
            </div>
            <div
              className={`flex justify-between font-bold ${
                differencePreview === 0
                  ? 'text-emerald-700'
                  : differencePreview > 0
                    ? 'text-[#124E3F]'
                    : 'text-red-700'
              }`}
            >
              <span>Diferencia en caja:</span>
              <span>
                {differencePreview > 0 ? '+' : ''}
                {formatQuetzales(differencePreview)}
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingClosing}
            className="w-full min-h-[46px] rounded-2xl bg-[#124E3F] text-white font-bold text-sm hover:bg-[#0C3A2E] transition cursor-pointer"
          >
            {savingClosing
              ? 'Guardando cierre...'
              : `Registrar cierre ${PERIOD_LABELS[periodType].toLowerCase()}`}
          </button>
        </form>

        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-base font-extrabold text-[#111815]">
              Historial de cierres ({visibleClosings.length})
            </h4>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={historyFilter}
                onChange={(e) =>
                  setHistoryFilter(e.target.value as 'all' | ClosingPeriodType)
                }
                className="min-h-[38px] rounded-xl border border-[#124E3F]/15 bg-white px-3 text-xs font-semibold"
              >
                <option value="all">Todos los cierres</option>
                <option value="daily">Solo diarios</option>
                <option value="biweekly">Solo quincenales</option>
                <option value="monthly">Solo mensuales</option>
              </select>
              <button
                type="button"
                disabled={visibleClosings.length === 0}
                onClick={() =>
                  downloadCsvFile(
                    `cierres-caja-casilla-${stall.stallNumber}`,
                    [
                      { header: 'Período', value: (c) => PERIOD_LABELS[c.periodType] },
                      { header: 'Etiqueta', value: (c) => c.periodLabel },
                      { header: 'Ventas App (Q)', value: (c) => c.appSales.toFixed(2) },
                      { header: 'Ventas Local (Q)', value: (c) => c.walkInSales.toFixed(2) },
                      { header: 'Gastos (Q)', value: (c) => c.expensesTotal.toFixed(2) },
                      { header: 'Esperado (Q)', value: (c) => c.expectedCash.toFixed(2) },
                      { header: 'Contado (Q)', value: (c) => c.countedCash.toFixed(2) },
                      { header: 'Diferencia (Q)', value: (c) => c.difference.toFixed(2) },
                      { header: 'Cerrado por', value: (c) => c.closedByName },
                    ],
                    visibleClosings
                  )
                }
                className="min-h-[38px] px-2.5 rounded-xl border border-[#124E3F]/20 bg-white text-[#124E3F] text-xs font-bold inline-flex items-center gap-1 hover:bg-[#E6F2EC] disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                type="button"
                disabled={visibleClosings.length === 0}
                onClick={() =>
                  printTableReport({
                    title: `Historial de Cierres — ${stall.businessName || `Casilla #${stall.stallNumber}`}`,
                    subtitle: `Registros: ${visibleClosings.length}`,
                    columns: [
                      { header: 'Período', value: (c) => `${PERIOD_LABELS[c.periodType]} · ${c.periodLabel}` },
                      { header: 'App', align: 'right', value: (c) => formatQuetzales(c.appSales) },
                      { header: 'Local', align: 'right', value: (c) => formatQuetzales(c.walkInSales) },
                      { header: 'Gastos', align: 'right', value: (c) => formatQuetzales(c.expensesTotal) },
                      { header: 'Contado', align: 'right', value: (c) => formatQuetzales(c.countedCash) },
                      { header: 'Diferencia', align: 'right', value: (c) => formatQuetzales(c.difference) },
                      { header: 'Responsable', value: (c) => c.closedByName },
                    ],
                    rows: visibleClosings,
                  })
                }
                className="min-h-[38px] px-2.5 rounded-xl bg-[#124E3F] text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-[#0C3A2E] disabled:opacity-50 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                PDF
              </button>
            </div>
          </div>

          {visibleClosings.length === 0 ? (
            <div className="rounded-3xl border border-[#124E3F]/10 bg-white p-10 text-center text-sm font-medium text-[#111815]/65 shadow-xs">
              Aún no has registrado cierres de caja en este local.
            </div>
          ) : (
            visibleClosings.map((c) => (
              <div
                key={c.id}
                className="rounded-2xl border border-[#124E3F]/10 bg-white p-4 space-y-2 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="font-display font-extrabold text-sm text-[#111815]">
                        Cierre {PERIOD_LABELS[c.periodType]} · {c.periodLabel}
                      </span>
                    </div>
                    <p className="text-xs text-[#111815]/65">
                      Cerrado por: <strong>{c.closedByName}</strong> (
                      {c.closedByRole}) · {formatShortDate(c.createdAt)}
                    </p>
                  </div>
                  {isOwnerMode && (
                    <button
                      type="button"
                      onClick={() => {
                        onAuditEvent?.(
                          'cierre_eliminado',
                          `Eliminó cierre ${PERIOD_LABELS[c.periodType].toLowerCase()} (${c.periodLabel})`
                        );
                        void deleteCashClosing(stall.id, c.id);
                      }}
                      className="p-1.5 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer"
                      aria-label="Eliminar cierre"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl bg-[#F8FAF8] p-2.5 text-xs font-mono-num">
                  <div>
                    <p className="text-[10px] text-[#111815]/60">Ventas</p>
                    <p className="font-bold">{formatQuetzales(c.totalSales)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#111815]/60">Gastos</p>
                    <p className="font-bold text-red-700">
                      -{formatQuetzales(c.expensesTotal)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#111815]/60">Contado</p>
                    <p className="font-bold">{formatQuetzales(c.countedCash)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#111815]/60">Diferencia</p>
                    <p
                      className={`font-bold ${
                        c.difference < 0 ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {c.difference > 0 ? '+' : ''}
                      {formatQuetzales(c.difference)}
                    </p>
                  </div>
                </div>
                {c.notes && (
                  <p className="text-xs text-[#111815]/70">Nota: {c.notes}</p>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
