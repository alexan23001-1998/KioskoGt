import React, { useEffect, useMemo, useState } from 'react';
import { Download, Printer, Search, ShieldAlert } from 'lucide-react';
import { subscribeStallAuditLogs } from '../../services/kioskoService';
import type { Stall, StallAuditLog } from '../../types/kiosko';
import { downloadCsvFile, printTableReport } from '../../utils/exportReports';

interface AuditLogTabProps {
  stall: Stall;
}

const formatLogDate = (log: StallAuditLog): string => {
  const dt = log.createdAt?.toDate ? log.createdAt.toDate() : null;
  if (!dt) return 'Ahora';
  return dt.toLocaleString('es-GT', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
};

export const AuditLogTab: React.FC<AuditLogTabProps> = ({ stall }) => {
  const [logs, setLogs] = useState<StallAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all');

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeStallAuditLogs(
      stall.id,
      (list) => {
        setLogs(list);
        setLoading(false);
      },
      () => setLoading(false),
    );
    return () => unsub();
  }, [stall.id]);

  const actions = useMemo(() => {
    return Array.from(new Set(logs.map((l) => l.action))).sort();
  }, [logs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (actionFilter !== 'all' && l.action !== actionFilter) return false;
      if (q) {
        const hay = `${l.actorName} ${l.actorRole} ${l.action} ${l.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, actionFilter, search]);

  const handleExportCsv = () => {
    downloadCsvFile(
      `auditoria-casilla-${stall.stallNumber}`,
      [
        { header: 'Fecha', value: (r) => formatLogDate(r) },
        { header: 'Usuario', value: (r) => r.actorName },
        { header: 'Rol', value: (r) => r.actorRole },
        { header: 'Acción', value: (r) => r.action },
        { header: 'Detalle', value: (r) => r.summary },
      ],
      filtered,
    );
  };

  const handlePrintPdf = () => {
    printTableReport({
      title: `Registro de Auditoría — ${stall.businessName || `Casilla #${stall.stallNumber}`}`,
      subtitle: 'Historial inmutable de acciones internas del negocio',
      kpis: [
        { label: 'Eventos mostrados', value: String(filtered.length) },
        { label: 'Total registrados', value: String(logs.length) },
      ],
      columns: [
        { header: 'Fecha', value: (r) => formatLogDate(r) },
        { header: 'Usuario', value: (r) => r.actorName },
        { header: 'Rol', value: (r) => r.actorRole },
        { header: 'Acción', value: (r) => r.action },
        { header: 'Detalle', value: (r) => r.summary },
      ],
      rows: filtered,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-extrabold text-[#111815] flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-[#124E3F]" />
            Registro de auditoría interno
          </h3>
          <p className="text-xs text-[#111815]/65 mt-0.5">
            Historial solo de lectura de cambios de pedidos, inventario, caja, promociones y seguridad.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="min-h-[38px] px-3 rounded-xl border border-[#124E3F]/20 bg-white text-[#124E3F] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#E6F2EC] disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            disabled={filtered.length === 0}
            className="min-h-[38px] px-3 rounded-xl bg-[#124E3F] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#0C3A2E] disabled:opacity-50 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            PDF / Imprimir
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por usuario, acción o detalle..."
            className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-xs"
          />
        </div>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
        >
          <option value="all">Todas las acciones ({logs.length})</option>
          {actions.map((a) => (
            <option key={a} value={a}>
              {a.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <p className="text-sm text-slate-500 py-8 text-center">Cargando historial...</p>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="text-sm font-semibold text-slate-700">
            Sin eventos de auditoría que coincidan.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F4F7F4] text-[#124E3F] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 font-bold whitespace-nowrap">Fecha</th>
                <th className="py-2.5 px-3 font-bold">Actor</th>
                <th className="py-2.5 px-3 font-bold">Acción</th>
                <th className="py-2.5 px-3 font-bold">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-3 font-mono-num text-slate-500 whitespace-nowrap">
                    {formatLogDate(log)}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className="font-bold text-slate-900">{log.actorName}</span>
                    <span className="block text-[10px] text-slate-500 capitalize">
                      {log.actorRole}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className="inline-block px-2 py-0.5 rounded-md bg-[#E6F2EC] text-[#124E3F] font-semibold text-[11px]">
                      {log.action.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-slate-700">{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
