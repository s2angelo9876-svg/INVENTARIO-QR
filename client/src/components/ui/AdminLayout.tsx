import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  FileSpreadsheet,
  ListChecks,
  LogOut,
  Menu,
  QrCode,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { ApiError, api } from '../../lib/api';
import { InstitutionalMark } from './InstitutionalMark';

interface AdminLayoutProps {
  children: ReactNode;
  title: string;
  printHideTitle?: boolean;
}

const navItems = [
  { to: '/admin', label: 'Bienes', icon: ListChecks, end: true },
  { to: '/admin/importar', label: 'Importar Excel', icon: FileSpreadsheet, end: false },
  { to: '/admin/qr', label: 'Código QR', icon: QrCode, end: false },
  { to: '/admin/ajustes', label: 'Ajustes', icon: Settings, end: false },
];

export function AdminLayout({ children, title, printHideTitle = false }: AdminLayoutProps) {
  const navigate = useNavigate();
  const [authState, setAuthState] = useState<'checking' | 'authenticated' | 'error'>('checking');
  const [authError, setAuthError] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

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
        setAuthError('No se pudo verificar la sesión del servidor. Verifique que el servicio esté activo.');
        setAuthState('error');
      }
    }
    verifySession();
    return () => {
      active = false;
    };
  }, [navigate]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const handleLogout = async () => {
    try {
      await api.adminLogout();
    } catch {
      // Ignore error and redirect to login
    }
    navigate('/admin/login', { replace: true });
  };

  if (authState === 'checking') {
    return (
      <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)]">
        <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
          <div className="mx-auto flex max-w-7xl items-center gap-3">
            <InstitutionalMark className="h-8 w-8 shrink-0" />
            <div className="h-5 w-48 animate-pulse rounded bg-[var(--bg-surface-muted)]" />
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6" role="status" aria-busy="true" aria-label="Verificando sesión">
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
        <div role="alert" className="w-full max-w-md rounded-lg border border-[#FCA5A5] bg-[var(--bg-surface)] p-6">
          <h1 className="text-lg font-bold text-[#991B1B]">Conexión interrumpida</h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">{authError}</p>
          <div className="mt-4 flex gap-3">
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

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)]">
      <a href="#main-content" className="skip-link print:hidden">
        Saltar al contenido principal
      </a>

      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] pt-[env(safe-area-inset-top)] print:hidden">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link to="/admin" className="flex min-h-[44px] min-w-0 items-center gap-2.5 rounded-md">
              <InstitutionalMark className="h-8 w-8 shrink-0" />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                  Inventario Patrimonial
                </p>
                <p className="truncate text-xs text-[var(--text-secondary)]">
                  I.E. Bandera del Perú · Administración
                </p>
              </div>
            </Link>
          </div>

          <nav aria-label="Navegación de administración" className="hidden items-center gap-1 md:flex">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `btn-press inline-flex min-h-[44px] items-center gap-2 rounded-md px-3 text-sm font-medium ${
                      isActive
                        ? 'bg-[var(--brand-primary)] text-white'
                        : 'hover-surface text-[var(--text-secondary)]'
                    }`
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="hidden items-center gap-2 md:flex">
            <Link
              to="/"
              className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[var(--border-default)] px-3 text-sm font-medium text-[var(--text-primary)]"
            >
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Consulta pública</span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[var(--border-default)] px-3 text-sm font-medium text-[var(--text-secondary)]"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Salir</span>
            </button>
          </div>

          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="admin-mobile-nav"
            aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
            className="btn-press hover-surface flex h-11 w-11 items-center justify-center rounded-md border border-[var(--border-default)] text-[var(--text-primary)] md:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>

        {mobileMenuOpen ? (
          <div id="admin-mobile-nav" className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 md:hidden">
            <nav aria-label="Menú móvil de administración" className="flex flex-col gap-1.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `btn-press inline-flex min-h-[44px] items-center gap-2.5 rounded-md px-3 text-base font-medium ${
                        isActive
                          ? 'bg-[var(--brand-primary)] text-white'
                          : 'hover-surface text-[var(--text-primary)]'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
              <div className="mt-2 flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-3">
                <Link
                  to="/"
                  onClick={() => setMobileMenuOpen(false)}
                  className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[var(--border-default)] px-3 text-base font-medium text-[var(--text-primary)]"
                >
                  <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Consulta pública</span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[var(--border-default)] px-3 text-base font-medium text-[#991B1B]"
                >
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Cerrar sesión</span>
                </button>
              </div>
            </nav>
          </div>
        ) : null}
      </header>

      <main
        id="main-content"
        className="mx-auto w-full max-w-7xl flex-1 scroll-mt-20 px-4 py-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-6 print:p-0"
      >
        <h1
          className={`text-balance text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl ${
            printHideTitle ? 'print:hidden' : ''
          }`}
        >
          {title}
        </h1>
        <div className="mt-4 print:mt-0">{children}</div>
      </main>
    </div>
  );
}
