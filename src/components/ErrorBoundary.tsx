import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Ocurrió un error inesperado.',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as {
          error?: string;
          operationType?: string;
          path?: string;
        };
        if (parsed.error) {
          friendly = `Error de permisos o conexión (${parsed.operationType || 'operación'} en ${parsed.path || 'base de datos'}): ${parsed.error}`;
        }
      } catch {
        // plain error message
      }

      return (
        <div className="min-h-screen bg-[#F4F7F4] text-[#111815] flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border-2 border-[#124E3F] bg-white p-6 shadow-lg">
            <div className="flex items-center gap-3 text-[#124E3F]">
              <AlertTriangle className="w-7 h-7 shrink-0" />
              <h2 className="text-xl font-extrabold text-[#111815]">
                Algo salió mal en KioskoGT
              </h2>
            </div>
            <p className="mt-3 text-sm text-[#111815]/80 break-words">
              {friendly}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 w-full flex items-center justify-center gap-2 rounded-xl bg-[#124E3F] px-4 py-3 text-sm font-bold text-white hover:bg-[#0C3A2E] transition"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Recargar KioskoGT</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
