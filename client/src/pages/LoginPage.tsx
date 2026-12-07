import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Cloud, Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import { ApiError, api } from '../lib/api';
import { useSlowLoading } from '../hooks/useSlowLoading';
import { InstitutionalMark } from '../components/ui/InstitutionalMark';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const setupCompleted = searchParams.get('setup') === 'ok';
  const justLoggedOut = Boolean((location.state as { loggedOut?: boolean } | null)?.loggedOut);

  const [checking, setChecking] = useState(!justLoggedOut);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalidPassword, setInvalidPassword] = useState(false);

  const passwordRef = useRef<HTMLInputElement>(null);
  const isSlowRequest = useSlowLoading(checking || isSubmitting, 3500);

  useEffect(() => {
    if (justLoggedOut) return;
    let active = true;
    async function checkState() {
      try {
        const setup = await api.getSetupStatus();
        if (!active) return;
        if (setup.needsSetup) {
          navigate('/admin/setup', { replace: true });
          return;
        }
        try {
          await api.adminMe();
          if (active) {
            navigate('/admin', { replace: true });
            return;
          }
        } catch {
          // Not authenticated yet, stay on login
        }
      } catch {
        // Ignore and allow login attempt
      } finally {
        if (active) setChecking(false);
      }
    }
    void checkState();
    return () => {
      active = false;
    };
  }, [navigate, justLoggedOut]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('Ingresa la contraseña de administrador.');
      setInvalidPassword(true);
      passwordRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setInvalidPassword(false);

    try {
      await api.adminLogin(password);
      navigate('/admin', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setInvalidPassword(true);
          setError('Contraseña incorrecta. Verifica e intenta nuevamente.');
          passwordRef.current?.focus();
        } else if (err.status === 429) {
          setError('Demasiados intentos de acceso. Espera unos minutos antes de reintentar.');
        } else {
          setError('No se pudo iniciar sesión. Intenta nuevamente.');
        }
      } else {
        setError('Error de conexión con el servidor. Verifica tu acceso a internet o red local.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)]">
      <div className="h-1 w-full bg-[var(--brand-crimson)]" aria-hidden="true" />
      <a href="#main-content" className="skip-link">
        Saltar al contenido principal
      </a>

      <main
        id="main-content"
        className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8"
      >
        <div className="mb-5 flex items-center gap-3">
          <InstitutionalMark className="h-10 w-10 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-[var(--text-primary)]">
              I.E. Bandera del Perú
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              UGEL Pisco · Panel de Inventario
            </p>
          </div>
        </div>

        <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
          {checking ? (
            <div role="status" aria-busy="true" className="space-y-3 py-4">
              <div className="h-6 w-40 animate-pulse rounded bg-[var(--bg-surface-muted)]" />
              <div className="h-11 w-full animate-pulse rounded bg-[var(--bg-surface-muted)]" />
              {isSlowRequest ? (
                <p className="flex items-start gap-2 rounded-md border border-[#93C5FD] bg-[#EFF6FF] p-2.5 text-xs text-[#1E3A5F]">
                  <Cloud className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Despertando servidor en la nube… puede tomar ~25 segundos la primera vez.</span>
                </p>
              ) : null}
            </div>
          ) : (
            <>
              <h1 className="text-balance text-xl font-bold text-[var(--text-primary)]">
                Acceso de administrador
              </h1>
              <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                Inicia sesión para gestionar el padrón de bienes, fotografías, códigos QR y exportación Excel.
              </p>

              {setupCompleted ? (
                <div
                  role="status"
                  className="mt-4 flex items-start gap-2.5 rounded-md border border-[#86EFAC] bg-[#DCFCE7] p-3 text-sm text-[#14532D]"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Configuración inicial guardada. Inicia sesión con tu contraseña.</span>
                </div>
              ) : null}

              <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="admin-password" className="block text-sm font-medium text-[var(--text-primary)]">
                    Contraseña
                  </label>
                  <div className="relative flex items-center">
                    <input
                      ref={passwordRef}
                      id="admin-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      aria-invalid={invalidPassword || undefined}
                      aria-describedby={error && invalidPassword ? 'login-error-msg' : undefined}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (invalidPassword) setInvalidPassword(false);
                      }}
                      placeholder="Ingresa tu contraseña…"
                      data-testid="admin-password"
                      className="w-full min-h-[44px] rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5 pr-12 text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      aria-pressed={showPassword}
                      className="btn-press hover-surface absolute right-0.5 flex h-11 w-11 items-center justify-center rounded-md text-[var(--text-secondary)]"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                    </button>
                  </div>
                </div>

                {error ? (
                  <div
                    id="login-error-msg"
                    role="alert"
                    aria-live="polite"
                    className="flex items-start gap-2.5 rounded-md border border-[#FCA5A5] bg-[#FEE2E2] p-3.5 text-sm text-[#991B1B]"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                ) : null}

                {isSlowRequest && isSubmitting ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="flex items-start gap-2 rounded-md border border-[#93C5FD] bg-[#EFF6FF] p-3 text-xs text-[#1E3A5F]"
                  >
                    <Cloud className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Conectando con el servidor en la nube… esto puede tardar ~25 segundos si estuvo en reposo.</span>
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  data-testid="admin-login-submit"
                  className="btn-press hover-primary inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[var(--brand-primary)] px-4 text-base font-semibold text-white disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                      <span>Verificando…</span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-4 w-4" aria-hidden="true" />
                      <span>Ingresar al panel</span>
                    </>
                  )}
                </button>
              </form>
            </>
          )}
        </section>

        <div className="mt-4 text-center">
          <Link to="/" className="inline-flex min-h-[44px] items-center px-3 text-sm font-medium text-[var(--text-secondary)] underline">
            Volver a consulta pública
          </Link>
        </div>
      </main>
    </div>
  );
}
