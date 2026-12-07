import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  FileSpreadsheet,
  ListChecks,
  Loader2,
  LogOut,
  Menu,
  QrCode,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { InstitutionalMark } from './InstitutionalMark';
import { useToast } from './ToastProvider';

interface AdminLayoutProps {
  children: ReactNode;
  title: string;
  printHideTitle?: boolean;
}

const navItems = [
  { to: '/admin', label: 'Bienes', shortLabel: 'Bienes', icon: ListChecks, end: true },
  { to: '/admin/importar', label: 'Importar Excel', shortLabel: 'Importar', icon: FileSpreadsheet, end: false },
  { to: '/admin/qr', label: 'Código QR', shortLabel: 'QR', icon: QrCode, end: false },
  { to: '/admin/ajustes', label: 'Ajustes', shortLabel: 'Ajustes', icon: Settings, end: false },
];

export function AdminLayout({ children, title, printHideTitle = false }: AdminLayoutProps) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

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
    if (loggingOut) return;
    setLoggingOut(true);
    const slowTimer = window.setTimeout(() => {
      showToast('Cerrando sesión en el servidor… espera un momento', 'info');
    }, 2500);
    try {
      await api.adminLogout();
    } catch {
      // Ignore error and redirect to login
    } finally {
      window.clearTimeout(slowTimer);
    }
    setMobileMenuOpen(false);
    showToast('Sesión cerrada correctamente', 'info');
    navigate('/admin/login', { replace: true, state: { loggedOut: true } });
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)]">
      <div className="h-1 w-full bg-[var(--brand-crimson)] print:hidden" aria-hidden="true" />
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
              disabled={loggingOut}
              onClick={() => void handleLogout()}
              className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[var(--border-default)] px-3 text-sm font-medium text-[var(--text-secondary)] disabled:opacity-60"
            >
              {loggingOut ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
              ) : (
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{loggingOut ? 'Saliendo…' : 'Salir'}</span>
            </button>
          </div>

          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="admin-mobile-nav"
            aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Más opciones'}
            className="btn-press hover-surface flex h-11 w-11 items-center justify-center rounded-md border border-[var(--border-default)] text-[var(--text-primary)] md:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>

        {mobileMenuOpen ? (
          <div id="admin-mobile-nav" className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 md:hidden">
            <div className="flex flex-col gap-2">
              <Link
                to="/"
                onClick={() => setMobileMenuOpen(false)}
                className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[var(--border-default)] px-3 text-base font-medium text-[var(--text-primary)]"
              >
                <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Ir a consulta pública</span>
              </Link>
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => void handleLogout()}
                className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[#FCA5A5] bg-[#FEE2E2] px-3 text-base font-medium text-[#991B1B] disabled:opacity-60"
              >
                {loggingOut ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                ) : (
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{loggingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}</span>
              </button>
            </div>
          </div>
        ) : null}
      </header>

      <main
        id="main-content"
        className="mx-auto w-full max-w-7xl flex-1 scroll-mt-20 px-4 py-5 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-6 md:pb-8 print:p-0"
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

      {/* Navegación inferior móvil ergonómica */}
      <nav
        aria-label="Navegación rápida móvil"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_-6px_rgba(15,23,42,0.08)] md:hidden print:hidden"
      >
        <div className="grid grid-cols-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `btn-press flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-semibold ${
                    isActive
                      ? 'text-[var(--brand-primary)]'
                      : 'text-[var(--text-secondary)]'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${
                        isActive ? 'bg-[#EFF6FF] text-[var(--brand-primary)]' : ''
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </span>
                    <span className="truncate">{item.shortLabel}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
