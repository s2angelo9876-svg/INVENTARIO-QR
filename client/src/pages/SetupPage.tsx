import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import { ApiError, api } from '../lib/api';
import { InstitutionalMark } from '../components/ui/InstitutionalMark';
import { PinInput } from '../components/ui/PinInput';

export function SetupPage() {
  const navigate = useNavigate();
  const [checking, setChecking] = useState(true);
  const [alreadyConfigured, setAlreadyConfigured] = useState(false);

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pin, setPin] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalidField, setInvalidField] = useState<'password' | 'pin' | null>(null);

  const passwordRef = useRef<HTMLInputElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    api
      .getSetupStatus()
      .then((res) => {
        if (!active) return;
        if (!res.needsSetup) {
          setAlreadyConfigured(true);
        }
        setChecking(false);
      })
      .catch(() => {
        if (!active) return;
        setError('No se pudo conectar con el servidor para verificar el estado inicial.');
        setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setError('La contraseña de administrador debe tener al menos 8 caracteres.');
      setInvalidField('password');
      passwordRef.current?.focus();
      return;
    }
    if (!/^\d{1,4}$/.test(pin)) {
      setError('El PIN público debe ser numérico de 1 a 4 dígitos.');
      setInvalidField('pin');
      pinRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setInvalidField(null);

    try {
      await api.submitSetup({ adminPassword: password, pin });
      navigate('/admin/login?setup=ok', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 403) {
          setError(
            'La configuración inicial solo puede realizarse una vez (y en modo local únicamente desde este equipo).'
          );
        } else if (err.status === 400) {
          setError('Verifica que la contraseña tenga al menos 8 caracteres y el PIN entre 1 y 4 dígitos.');
        } else {
          setError('No se pudo guardar la configuración inicial.');
        }
      } else {
        setError('Error de red al guardar la configuración.');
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
              UGEL Pisco · Sistema de Inventario QR
            </p>
          </div>
        </div>

        <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
          {checking ? (
            <div role="status" aria-busy="true" className="space-y-3 py-4">
              <div className="h-6 w-48 animate-pulse rounded bg-[var(--bg-surface-muted)]" />
              <div className="h-11 w-full animate-pulse rounded bg-[var(--bg-surface-muted)]" />
              <div className="h-11 w-full animate-pulse rounded bg-[var(--bg-surface-muted)]" />
            </div>
          ) : alreadyConfigured ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-[#14532D]">
                <ShieldCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
                <h1 className="text-lg font-bold text-[var(--text-primary)]">
                  Sistema ya configurado
                </h1>
              </div>
              <p className="text-sm text-[var(--text-secondary)]">
                La contraseña de administrador y el PIN institucional ya fueron establecidos.
              </p>
              <Link
                to="/admin/login"
                className="btn-press hover-primary inline-flex min-h-[44px] w-full items-center justify-center rounded-md bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white"
              >
                Ir a iniciar sesión
              </Link>
            </div>
          ) : (
            <>
              <h1 className="text-balance text-xl font-bold text-[var(--text-primary)]">
                Configuración inicial
              </h1>
              <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                Define la contraseña del administrador y el PIN de consulta para los docentes.
              </p>

              <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="setup-password" className="block text-sm font-medium text-[var(--text-primary)]">
                    Contraseña de administrador
                  </label>
                  <div className="relative flex items-center">
                    <input
                      ref={passwordRef}
                      id="setup-password"
                      name="adminPassword"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      aria-invalid={invalidField === 'password' || undefined}
                      aria-describedby={error && invalidField === 'password' ? 'setup-error-msg' : undefined}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (invalidField === 'password') setInvalidField(null);
                      }}
                      placeholder="Mínimo 8 caracteres…"
                      data-testid="setup-password"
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
                  <p className="text-xs text-[var(--text-secondary)]">
                    Usa al menos 8 caracteres. Se requiere para importar Excel, subir fotos y generar QR.
                  </p>
                </div>

                <PinInput
                  id="setup-pin"
                  label="PIN de consulta pública (1 a 4 dígitos)"
                  value={pin}
                  onChange={(nextPin) => {
                    setPin(nextPin);
                    if (invalidField === 'pin') setInvalidField(null);
                  }}
                  required
                  helperText="Código numérico corto que usarán los usuarios al escanear el QR."
                  errorId={error && invalidField === 'pin' ? 'setup-error-msg' : undefined}
                  ariaInvalid={invalidField === 'pin'}
                  inputRef={pinRef}
                  testId="setup-pin"
                />

                {error ? (
                  <div
                    id="setup-error-msg"
                    role="alert"
                    aria-live="polite"
                    className="flex items-start gap-2.5 rounded-md border border-[#FCA5A5] bg-[#FEE2E2] p-3.5 text-sm text-[#991B1B]"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  data-testid="setup-submit"
                  className="btn-press hover-primary inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[var(--brand-primary)] px-4 text-base font-semibold text-white disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                      <span>Guardando…</span>
                    </>
                  ) : (
                    <span>Guardar y continuar</span>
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
