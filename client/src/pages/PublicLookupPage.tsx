import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CameraOff,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  History,
  Loader2,
  Lock,
  Printer,
  Search,
  ShieldCheck,
  X,
  ZoomIn,
} from 'lucide-react';
import { ApiError, api } from '../lib/api';
import { useSlowLoading } from '../hooks/useSlowLoading';
import type { ItemDetail, PublicMeta } from '../types/api';
import { ConditionBadge } from '../components/ui/ConditionBadge';
import { InstitutionalMark } from '../components/ui/InstitutionalMark';
import { PinInput } from '../components/ui/PinInput';
import { PhotoLightbox } from '../components/ui/PhotoLightbox';
import { useToast } from '../components/ui/ToastProvider';

const MONO_LABELS = new Set(['N° DE ORDEN', 'CÓDIGO PATRIMONIAL', 'SERIE']);
const RECENT_STORAGE_KEY = 'qr_inv_recent_lookups_v1';
const MAX_RECENT = 5;

interface RecentLookup {
  query: string;
  orden: number;
  denominacion: string;
}

function readRecentLookups(): RecentLookup[] {
  try {
    const raw = window.sessionStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is RecentLookup =>
          Boolean(entry) &&
          typeof (entry as RecentLookup).query === 'string' &&
          typeof (entry as RecentLookup).orden === 'number' &&
          typeof (entry as RecentLookup).denominacion === 'string'
      )
      .slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

function saveRecentLookups(items: RecentLookup[]): void {
  try {
    window.sessionStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(items.slice(0, MAX_RECENT)));
  } catch {
    // Ignore storage quota errors
  }
}

function clearRecentLookups(): void {
  try {
    window.sessionStorage.removeItem(RECENT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function PublicLookupPage() {
  const [searchParams] = useSearchParams();
  const initialQuery = searchParams.get('item')?.trim() ?? '';
  const { showToast } = useToast();

  const [meta, setMeta] = useState<PublicMeta | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);

  const [itemQuery, setItemQuery] = useState(initialQuery);
  const [pin, setPin] = useState('');
  const [hasSession, setHasSession] = useState(false);
  const [recentLookups, setRecentLookups] = useState<RecentLookup[]>(() => readRecentLookups());
  const [isLoading, setIsLoading] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalidField, setInvalidField] = useState<'item' | 'pin' | null>(null);
  const [result, setResult] = useState<ItemDetail | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const itemInputRef = useRef<HTMLInputElement>(null);
  const pinInputRef = useRef<HTMLInputElement>(null);
  const isSlowWake = useSlowLoading(isLoading, 3500);

  useEffect(() => {
    let active = true;
    api
      .getPublicMeta()
      .then((data) => {
        if (active) setMeta(data);
      })
      .catch(() => {
        // Fallback metadata displayed automatically
      });
    api
      .getSetupStatus()
      .then((status) => {
        if (active) setNeedsSetup(status.needsSetup);
      })
      .catch(() => {
        // Ignore non-blocking check
      });
    return () => {
      active = false;
    };
  }, []);

  const recordRecent = (item: ItemDetail) => {
    const entry: RecentLookup = {
      query: item.codigoPatrimonial || String(item.orden),
      orden: item.orden,
      denominacion: item.denominacion,
    };
    setRecentLookups((prev) => {
      const next = [entry, ...prev.filter((r) => r.orden !== item.orden)].slice(0, MAX_RECENT);
      saveRecentLookups(next);
      return next;
    });
  };

  const executeLookup = async (trimmedItem: string, explicitPin?: string) => {
    setIsLoading(true);
    setError(null);
    setInvalidField(null);
    setCopiedCode(false);

    try {
      const activePin = explicitPin !== undefined ? explicitPin : pin;
      const payload =
        hasSession && !activePin ? { item: trimmedItem } : { item: trimmedItem, pin: activePin };
      const data = await api.publicLookup(payload);
      setResult(data.item);
      setHasSession(true);
      setLightboxIndex(null);
      recordRecent(data.item);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setHasSession(false);
          setInvalidField('pin');
          setError('PIN incorrecto. Verifica los dígitos e intenta de nuevo.');
          window.setTimeout(() => pinInputRef.current?.focus(), 0);
        } else if (err.status === 404) {
          setHasSession(true);
          setInvalidField('item');
          setError('No se encontró ningún bien con ese número de orden o código patrimonial.');
          itemInputRef.current?.focus();
        } else if (err.status === 429) {
          const secs = err.retryAfterSeconds ?? 600;
          const mins = Math.ceil(secs / 60);
          setError(
            `Demasiados intentos fallidos. Por seguridad, espera aproximadamente ${mins} min (${secs} s) antes de volver a intentar.`
          );
        } else if (err.status === 400) {
          setError(
            'Revisa los datos ingresados: número de orden o código válido y PIN numérico (1–4 dígitos).'
          );
        } else {
          setError('No se pudo consultar el bien en este momento. Intenta nuevamente.');
        }
      } else {
        setError('Error de conexión con el servidor. Verifica tu acceso a internet o red local.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedItem = itemQuery.trim();
    if (!trimmedItem) {
      setError('Ingresa el número de orden o el código patrimonial de 12 dígitos.');
      setInvalidField('item');
      itemInputRef.current?.focus();
      return;
    }
    if (!hasSession && !/^\d{1,4}$/.test(pin)) {
      setError('Ingresa el PIN numérico de 1 a 4 dígitos.');
      setInvalidField('pin');
      pinInputRef.current?.focus();
      return;
    }

    await executeLookup(trimmedItem);
  };

  const handleQuickRecent = async (entry: RecentLookup) => {
    setItemQuery(entry.query);
    if (hasSession) {
      await executeLookup(entry.query, '');
    } else {
      pinInputRef.current?.focus();
    }
  };

  const handleNewSearch = () => {
    setResult(null);
    setError(null);
    setInvalidField(null);
    setItemQuery('');
    setLightboxIndex(null);
    setCopiedCode(false);
    window.setTimeout(() => itemInputRef.current?.focus(), 0);
  };

  const handlePublicLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    const slowTimer = window.setTimeout(() => {
      showToast('Cerrando sesión en el servidor… espera un momento', 'info');
    }, 2500);
    try {
      await api.publicLogout();
    } catch {
      // Ignore error and reset local session indicator
    } finally {
      window.clearTimeout(slowTimer);
      setLoggingOut(false);
    }
    clearRecentLookups();
    setRecentLookups([]);
    setHasSession(false);
    setPin('');
    setResult(null);
    setError(null);
    setInvalidField(null);
    showToast('Sesión de consulta cerrada', 'info');
  };

  const handleCopyCode = async () => {
    if (!result?.codigoPatrimonial) return;
    try {
      await navigator.clipboard.writeText(result.codigoPatrimonial);
      setCopiedCode(true);
      showToast(`Código ${result.codigoPatrimonial} copiado`, 'info');
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      showToast('No se pudo copiar al portapapeles', 'error');
    }
  };

  const summaryValues = useMemo(() => {
    if (!result) return null;
    const findVal = (keyword: string) =>
      result.fields.find((f) => f.label.toUpperCase().includes(keyword))?.value.trim() ?? '';
    const marca = findVal('MARCA');
    const modelo = findVal('MODELO');
    const serie = findVal('SERIE');
    const estado = findVal('ESTADO');
    const situacion = findVal('SITUACI');
    return {
      marcaModelo: [marca, modelo].filter(Boolean).join(' · ') || '—',
      serie: serie || '—',
      estado,
      situacion,
    };
  }, [result]);

  const institutionText = meta?.institution || 'BANDERA DEL PERÚ';
  const entityText = meta?.entity || 'UGEL PISCO · INVENTARIO PATRIMONIAL';

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)]">
      <div className="h-1 w-full bg-[var(--brand-crimson)] print:hidden" aria-hidden="true" />
      <a href="#main-content" className="skip-link print:hidden">
        Saltar al contenido principal
      </a>

      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <InstitutionalMark className="h-9 w-9 shrink-0" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                I.E. {institutionText}
              </p>
              <p className="text-xs leading-snug text-[var(--text-secondary)]">
                {entityText}
              </p>
            </div>
          </div>
          <Link
            to="/admin"
            className="btn-press hover-surface inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-md border border-[var(--border-default)] px-3.5 text-xs font-semibold text-[var(--text-primary)] print:hidden"
          >
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Admin</span>
          </Link>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto w-full max-w-2xl flex-1 scroll-mt-20 px-4 py-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] print:max-w-none print:p-0"
      >
        {needsSetup ? (
          <div
            role="status"
            className="mb-4 flex flex-col gap-2 rounded-lg border border-[#FCD34D] bg-[#FEF3C7] p-4 text-sm text-[#78350F] print:hidden"
          >
            <p className="font-semibold">Configuración inicial pendiente</p>
            <p>
              Configura la contraseña de administrador y el PIN institucional para activar la consulta de bienes.
            </p>
            <div>
              <Link
                to="/admin/setup"
                className="btn-press inline-flex min-h-[44px] items-center rounded-md bg-[#78350F] px-3.5 text-xs font-semibold text-white"
              >
                Ir a configuración inicial
              </Link>
            </div>
          </div>
        ) : null}

        {!result ? (
          <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
            <h1 className="text-balance text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              Consulta de Bien Patrimonial
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Ingresa el número de orden o código patrimonial de 12 dígitos junto con el PIN institucional.
            </p>

            {initialQuery && !hasSession ? (
              <div
                role="status"
                className="mt-4 flex items-start gap-2 rounded-md border border-[#93C5FD] bg-[#EFF6FF] px-3.5 py-2.5 text-xs font-medium text-[#1E3A5F]"
              >
                <Search className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Bien <strong className="font-mono-code">{initialQuery}</strong> preseleccionado — ingresa el PIN para ver su ficha y fotos.
                </span>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="lookup-item" className="block text-sm font-medium text-[var(--text-primary)]">
                  N° de orden o código patrimonial
                </label>
                <div className="relative flex items-center">
                  <input
                    ref={itemInputRef}
                    id="lookup-item"
                    name="item"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="search"
                    required
                    aria-invalid={invalidField === 'item' || undefined}
                    aria-describedby={error && invalidField === 'item' ? 'lookup-error-msg' : undefined}
                    value={itemQuery}
                    onChange={(e) => {
                      setItemQuery(e.target.value);
                      if (invalidField === 'item') setInvalidField(null);
                    }}
                    placeholder="Ej. 188 o 050000021750…"
                    data-testid="lookup-item"
                    className="font-mono-code w-full min-h-[44px] rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] py-2.5 pr-12 pl-3.5 text-base text-[var(--text-primary)] placeholder:font-sans placeholder:text-[var(--text-muted)]"
                  />
                  {itemQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setItemQuery('');
                        itemInputRef.current?.focus();
                      }}
                      aria-label="Limpiar número o código"
                      className="btn-press hover-surface absolute right-0.5 flex h-11 w-11 items-center justify-center rounded-md text-[var(--text-secondary)]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </div>

              {!hasSession ? (
                <PinInput
                  id="lookup-pin"
                  label="PIN de consulta (1 a 4 dígitos)"
                  value={pin}
                  onChange={(nextPin) => {
                    setPin(nextPin);
                    if (invalidField === 'pin') setInvalidField(null);
                  }}
                  required
                  helperText="Solicita el PIN de acceso al responsable de inventario."
                  errorId={error && invalidField === 'pin' ? 'lookup-error-msg' : undefined}
                  ariaInvalid={invalidField === 'pin'}
                  inputRef={pinInputRef}
                  testId="lookup-pin"
                />
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#86EFAC] bg-[#DCFCE7] px-3.5 py-1.5 text-sm text-[#14532D]">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Sesión verificada (no necesitas reingresar el PIN)</span>
                  </span>
                  <button
                    type="button"
                    disabled={loggingOut}
                    onClick={() => void handlePublicLogout()}
                    className="btn-press inline-flex min-h-[44px] items-center gap-1.5 rounded px-2.5 text-xs font-semibold underline disabled:opacity-60"
                  >
                    {loggingOut ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
                    <span>{loggingOut ? 'Cerrando…' : 'Cerrar sesión'}</span>
                  </button>
                </div>
              )}

              {error ? (
                <div
                  id="lookup-error-msg"
                  role="alert"
                  aria-live="polite"
                  data-testid="lookup-error"
                  className="flex items-start gap-2.5 rounded-md border border-[#FCA5A5] bg-[#FEE2E2] p-3.5 text-sm text-[#991B1B]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              ) : null}

              {isSlowWake ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex items-start gap-2.5 rounded-md border border-[#93C5FD] bg-[#EFF6FF] p-3 text-xs text-[#1E3A5F]"
                >
                  <Cloud className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Despertando servidor en la nube… la primera consulta puede demorar unos 25 segundos. Las siguientes serán instantáneas.
                  </span>
                </div>
              ) : null}

              <button
                type="submit"
                disabled={isLoading}
                data-testid="lookup-submit"
                className="btn-press hover-primary inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[var(--brand-primary)] px-4 text-base font-semibold text-white disabled:opacity-60"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Consultando…</span>
                  </>
                ) : (
                  <>
                    <Search className="h-5 w-5" aria-hidden="true" />
                    <span>Consultar bien</span>
                  </>
                )}
              </button>
            </form>

            {hasSession && recentLookups.length > 0 ? (
              <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                  <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Consultas recientes en esta sesión</span>
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {recentLookups.map((entry) => (
                    <button
                      key={entry.orden}
                      type="button"
                      disabled={isLoading}
                      onClick={() => void handleQuickRecent(entry)}
                      className="btn-press hover-surface inline-flex min-h-[40px] max-w-full items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] disabled:opacity-50"
                    >
                      <span className="font-mono-code font-bold text-[var(--brand-primary)]">
                        N° {entry.orden}
                      </span>
                      <span className="truncate">{entry.denominacion}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        ) : (
          <article data-testid="item-detail" className="space-y-4">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5 print:border-0 print:p-0">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-code inline-flex items-center rounded-md border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text-primary)]">
                      Orden N° {result.orden}
                    </span>
                    {result.codigoPatrimonial ? (
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        title="Copiar código patrimonial"
                        className="btn-press hover-surface font-mono-code inline-flex min-h-[30px] items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-secondary)] print:border-0"
                      >
                        <span>{result.codigoPatrimonial}</span>
                        {copiedCode ? (
                          <Check className="h-3.5 w-3.5 text-[#15803D] print:hidden" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 text-[var(--text-muted)] print:hidden" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      <span className="inline-flex items-center rounded-md border border-[#FCD34D] bg-[#FEF3C7] px-2.5 py-0.5 text-xs font-semibold text-[#78350F]">
                        Sin código patrimonial
                      </span>
                    )}
                  </div>
                  <h1 className="mt-2.5 text-balance break-words text-xl font-bold text-[var(--text-primary)]">
                    {result.denominacion}
                  </h1>
                </div>

                <div className="flex flex-wrap items-center gap-2 print:hidden">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    aria-label="Imprimir ficha del bien"
                    className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--text-primary)]"
                  >
                    <Printer className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">Imprimir</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleNewSearch}
                    data-testid="new-search"
                    className="btn-press hover-surface inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-sm font-semibold text-[var(--text-primary)]"
                  >
                    <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Nueva búsqueda</span>
                  </button>
                </div>
              </div>

              {summaryValues ? (
                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[var(--border-subtle)] pt-3.5 sm:grid-cols-4">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-secondary)]">Marca / Modelo</p>
                    <p className="mt-0.5 truncate text-sm font-semibold text-[var(--text-primary)]" title={summaryValues.marcaModelo}>
                      {summaryValues.marcaModelo}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-secondary)]">Serie</p>
                    <p className="font-mono-code mt-0.5 truncate text-sm font-semibold text-[var(--text-primary)]" title={summaryValues.serie}>
                      {summaryValues.serie}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-secondary)]">Conservación</p>
                    <div className="mt-1">
                      <ConditionBadge value={summaryValues.estado} kind="estado" />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-secondary)]">Situación</p>
                    <div className="mt-1">
                      <ConditionBadge value={summaryValues.situacion} kind="situacion" />
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5 print:break-inside-avoid">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Registro fotográfico
                </h2>
                <span className="text-xs font-semibold text-[var(--text-secondary)] tabular-nums">
                  {result.images.length} / 4 fotos
                </span>
              </div>

              {result.images.length > 0 ? (
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {result.images.map((img, idx) => (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => setLightboxIndex(idx)}
                      aria-label={`Ampliar fotografía ${idx + 1} de ${result.denominacion}`}
                      className="btn-press group relative overflow-hidden rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-left"
                    >
                      <img
                        src={img.thumbUrl}
                        alt={`${result.denominacion} — fotografía ${idx + 1}`}
                        width={400}
                        height={300}
                        loading={idx < 2 ? 'eager' : 'lazy'}
                        data-testid="item-image"
                        className="aspect-[4/3] w-full object-cover"
                      />
                      <span className="absolute right-1.5 bottom-1.5 flex h-7 w-7 items-center justify-center rounded bg-[#0F172A]/75 text-white print:hidden">
                        <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="mt-3 flex items-center gap-3 rounded-md border border-dashed border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-4 py-5 text-sm text-[var(--text-secondary)]">
                  <CameraOff className="h-5 w-5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                  <span>Este bien aún no cuenta con fotografías registradas.</span>
                </div>
              )}
            </section>

            <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Ficha técnica del bien
              </h2>
              <dl className="mt-3 divide-y divide-[var(--border-subtle)]">
                {result.fields.map((field) => {
                  const isMono = MONO_LABELS.has(field.label);
                  const hasValue = field.value.trim().length > 0;
                  return (
                    <div
                      key={field.label}
                      data-testid="item-field"
                      data-label={field.label}
                      className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4"
                    >
                      <dt className="text-xs font-semibold tracking-wide text-[var(--text-secondary)] sm:pt-0.5">
                        {field.label}
                      </dt>
                      <dd
                        className={`sm:col-span-2 break-words whitespace-pre-line text-sm ${
                          hasValue
                            ? isMono
                              ? 'font-mono-code font-medium text-[var(--text-primary)]'
                              : 'text-[var(--text-primary)]'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {hasValue ? field.value : '—'}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </section>

            {result.general.length > 0 ? (
              <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-4 sm:p-5">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Datos de asignación institucional
                </h2>
                <dl className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {result.general.map((item) => (
                    <div key={item.label} className="min-w-0">
                      <dt className="text-xs font-medium text-[var(--text-secondary)]">
                        {item.label}
                      </dt>
                      <dd className="mt-0.5 break-words text-sm font-semibold text-[var(--text-primary)]">
                        {item.value || '—'}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[var(--text-secondary)] print:hidden">
              <span className="inline-flex items-center gap-1.5 text-[#14532D]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Consulta autorizada</span>
              </span>
              {hasSession ? (
                <button
                  type="button"
                  disabled={loggingOut}
                  onClick={() => void handlePublicLogout()}
                  className="btn-press inline-flex min-h-[44px] items-center gap-1.5 rounded px-2.5 font-medium text-[var(--text-secondary)] underline disabled:opacity-60"
                >
                  {loggingOut ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
                  <span>{loggingOut ? 'Cerrando sesión…' : 'Cerrar sesión de consulta'}</span>
                </button>
              ) : null}
            </div>
          </article>
        )}
      </main>

      <PhotoLightbox
        images={result?.images ?? []}
        activeIndex={lightboxIndex}
        itemLabel={result?.denominacion ?? ''}
        onClose={() => setLightboxIndex(null)}
        onChangeIndex={setLightboxIndex}
      />
    </div>
  );
}
