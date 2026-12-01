import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CameraOff,
  CheckCircle2,
  Loader2,
  Lock,
  Search,
  ShieldCheck,
  ZoomIn,
} from 'lucide-react';
import { ApiError, api } from '../lib/api';
import type { ItemDetail, PublicMeta } from '../types/api';
import { InstitutionalMark } from '../components/ui/InstitutionalMark';
import { PinInput } from '../components/ui/PinInput';
import { PhotoLightbox } from '../components/ui/PhotoLightbox';

const MONO_LABELS = new Set(['N° DE ORDEN', 'CÓDIGO PATRIMONIAL', 'SERIE']);

export function PublicLookupPage() {
  const [searchParams] = useSearchParams();
  const initialQuery = searchParams.get('item') ?? '';

  const [meta, setMeta] = useState<PublicMeta | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);

  const [itemQuery, setItemQuery] = useState(initialQuery);
  const [pin, setPin] = useState('');
  const [hasSession, setHasSession] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalidField, setInvalidField] = useState<'item' | 'pin' | null>(null);
  const [result, setResult] = useState<ItemDetail | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const itemInputRef = useRef<HTMLInputElement>(null);
  const pinInputRef = useRef<HTMLInputElement>(null);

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

    setIsLoading(true);
    setError(null);
    setInvalidField(null);

    try {
      const payload = hasSession && !pin ? { item: trimmedItem } : { item: trimmedItem, pin };
      const data = await api.publicLookup(payload);
      setResult(data.item);
      setHasSession(true);
      setLightboxIndex(null);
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
          setError('Revisa los datos ingresados: número de orden o código válido y PIN numérico (1–4 dígitos).');
        } else {
          setError('No se pudo consultar el bien en este momento. Intenta nuevamente.');
        }
      } else {
        setError('Error de conexión con el servidor local. Verifica tu conexión Wi-Fi.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleNewSearch = () => {
    setResult(null);
    setError(null);
    setInvalidField(null);
    setItemQuery('');
    setLightboxIndex(null);
  };

  const handlePublicLogout = async () => {
    try {
      await api.publicLogout();
    } catch {
      // Ignore error and reset local session indicator
    }
    setHasSession(false);
    setPin('');
    setResult(null);
    setError(null);
    setInvalidField(null);
  };

  const institutionText = meta?.institution || 'BANDERA DEL PERÚ';
  const entityText = meta?.entity || 'UGEL PISCO · INVENTARIO PATRIMONIAL';

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)]">
      <a href="#main-content" className="skip-link">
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
            className="btn-press hover-surface inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-md border border-[var(--border-default)] px-3.5 text-xs font-semibold text-[var(--text-primary)]"
          >
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Admin</span>
          </Link>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto w-full max-w-2xl flex-1 scroll-mt-20 px-4 py-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
      >
        {needsSetup ? (
          <div
            role="status"
            className="mb-4 flex flex-col gap-2 rounded-lg border border-[#FCD34D] bg-[#FEF3C7] p-4 text-sm text-[#78350F]"
          >
            <p className="font-semibold">Configuración inicial pendiente</p>
            <p>
              Si estás en la computadora principal del inventario, configura la contraseña de administrador y el PIN de consulta.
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

            <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="lookup-item" className="block text-sm font-medium text-[var(--text-primary)]">
                  N° de orden o código patrimonial
                </label>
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
                  className="font-mono-code w-full min-h-[44px] rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-base text-[var(--text-primary)] placeholder:font-sans placeholder:text-[var(--text-muted)]"
                />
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
                    onClick={handlePublicLogout}
                    className="btn-press inline-flex min-h-[44px] items-center rounded px-2.5 text-xs font-semibold underline"
                  >
                    Cerrar sesión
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
          </section>
        ) : (
          <article data-testid="item-detail" className="space-y-4">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-code inline-flex items-center rounded-md border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text-primary)]">
                      Orden N° {result.orden}
                    </span>
                    {result.codigoPatrimonial ? (
                      <span className="font-mono-code inline-flex items-center rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
                        {result.codigoPatrimonial}
                      </span>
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

            <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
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
                      <span className="absolute right-1.5 bottom-1.5 flex h-7 w-7 items-center justify-center rounded bg-[#0F172A]/75 text-white">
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

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5 text-[#14532D]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Consulta autorizada</span>
              </span>
              {hasSession ? (
                <button
                  type="button"
                  onClick={handlePublicLogout}
                  className="btn-press inline-flex min-h-[44px] items-center rounded px-2.5 font-medium text-[var(--text-secondary)] underline"
                >
                  Cerrar sesión de consulta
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
