import { useEffect, useState } from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { Cloud } from 'lucide-react';
import { ApiError, api } from '../../lib/api';
import { useSlowLoading } from '../../hooks/useSlowLoading';
import { InstitutionalMark } from './InstitutionalMark';

export function AdminGuard() {
  const navigate = useNavigate();
  const [authState, setAuthState] = useState<'checking' | 'authenticated' | 'error'>('checking');
  const [authError, setAuthError] = useState<string | null>(null);
  const isSlowWake = useSlowLoading(authState === 'checking', 3500);

  useEffect(() => {
    let active = true;
    async function verifySession() {
      try {
        const setup = await api.getSetupStatus();
        if (!active) return;
        if (setup.needsSetup) {
          navigate('/admin/setup', { replace: true });
          return;
        }
        await api.adminMe();
        if (!active) return;
        setAuthState('authenticated');
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          navigate('/admin/login', { replace: true });
          return;
        }
        setAuthError(
          'No se pudo verificar la sesión con el servidor. Verifica tu conexión a internet e intenta nuevamente.'
        );
        setAuthState('error');
      }
    }
    void verifySession();
    return () => {
      active = false;
    };
  }, [navigate]);

  if (authState === 'checking') {
    return (
      <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)]">
        <div className="h-1 w-full bg-[var(--brand-crimson)]" aria-hidden="true" />
        <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
          <div className="mx-auto flex max-w-7xl items-center gap-3">
            <InstitutionalMark className="h-8 w-8 shrink-0" />
            <div className="h-5 w-48 animate-pulse rounded bg-[var(--bg-surface-muted)]" />
          </div>
        </header>
        <main
          className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6"
          role="status"
          aria-busy="true"
          aria-label="Verificando sesión"
        >
          {isSlowWake ? (
            <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-[#93C5FD] bg-[#EFF6FF] p-3.5 text-sm text-[#1E3A5F]">
              <Cloud className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Conectando con el servidor en la nube… si estuvo inactivo, despertar puede tomar unos 25 segundos.
              </span>
            </div>
          ) : null}
          <div className="space-y-4">
            <div className="h-8 w-64 animate-pulse rounded bg-[var(--bg-surface-muted)]" />
            <div className="h-40 w-full animate-pulse rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]" />
          </div>
        </main>
      </div>
    );
  }

  if (authState === 'error') {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] p-4">
        <div
          role="alert"
          className="w-full max-w-md rounded-lg border border-[#FCA5A5] bg-[var(--bg-surface)] p-6"
        >
          <h1 className="text-lg font-bold text-[#991B1B]">Conexión interrumpida</h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">{authError}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-press hover-primary min-h-[44px] rounded-md bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white"
            >
              Reintentar
            </button>
            <Link
              to="/"
              className="btn-press hover-surface inline-flex min-h-[44px] items-center rounded-md border border-[var(--border-default)] px-4 text-sm font-medium text-[var(--text-primary)]"
            >
              Ir a consulta pública
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <Outlet />;
}
