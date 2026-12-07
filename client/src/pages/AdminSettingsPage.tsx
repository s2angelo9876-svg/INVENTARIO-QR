import { useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
} from 'lucide-react';
import { ApiError, api } from '../lib/api';
import { AdminLayout } from '../components/ui/AdminLayout';
import { PinInput } from '../components/ui/PinInput';
import { useToast } from '../components/ui/ToastProvider';

export function AdminSettingsPage() {
  const { showToast } = useToast();
  const [pin, setPin] = useState('');
  const [pinSaving, setPinSaving] = useState(false);
  const [pinInvalid, setPinInvalid] = useState(false);
  const [pinStatus, setPinStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passSaving, setPassSaving] = useState(false);
  const [invalidPassField, setInvalidPassField] = useState<'current' | 'new' | null>(null);
  const [passStatus, setPassStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const pinRef = useRef<HTMLInputElement>(null);
  const currentPassRef = useRef<HTMLInputElement>(null);
  const newPassRef = useRef<HTMLInputElement>(null);

  const handlePinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{1,4}$/.test(pin)) {
      setPinStatus({ type: 'error', text: 'El PIN debe ser numérico de 1 a 4 dígitos.' });
      setPinInvalid(true);
      pinRef.current?.focus();
      return;
    }

    setPinSaving(true);
    setPinStatus(null);
    setPinInvalid(false);
    try {
      await api.updatePin(pin);
      setPin('');
      setPinStatus({
        type: 'success',
        text: 'PIN de consulta actualizado correctamente.',
      });
      showToast('PIN institucional actualizado');
    } catch {
      setPinStatus({
        type: 'error',
        text: 'No se pudo actualizar el PIN. Verifica los datos e intenta nuevamente.',
      });
    } finally {
      setPinSaving(false);
    }
  };

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentPassword) {
      setPassStatus({ type: 'error', text: 'Ingresa tu contraseña actual.' });
      setInvalidPassField('current');
      currentPassRef.current?.focus();
      return;
    }
    if (newPassword.length < 8) {
      setPassStatus({ type: 'error', text: 'La nueva contraseña debe tener al menos 8 caracteres.' });
      setInvalidPassField('new');
      newPassRef.current?.focus();
      return;
    }

    setPassSaving(true);
    setPassStatus(null);
    setInvalidPassField(null);
    try {
      await api.updatePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setPassStatus({
        type: 'success',
        text: 'Contraseña de administrador actualizada.',
      });
      showToast('Contraseña de administrador actualizada');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setInvalidPassField('current');
        setPassStatus({
          type: 'error',
          text: 'La contraseña actual no es correcta.',
        });
        currentPassRef.current?.focus();
      } else {
        setPassStatus({
          type: 'error',
          text: 'No se pudo cambiar la contraseña.',
        });
      }
    } finally {
      setPassSaving(false);
    }
  };

  return (
    <AdminLayout title="Ajustes y Exportación">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* PIN global de consulta */}
        <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            PIN de consulta pública
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Define el PIN numérico de 1 a 4 dígitos que solicitan las consultas desde dispositivos móviles.
          </p>

          <form onSubmit={handlePinSubmit} noValidate className="mt-4 space-y-4">
            <PinInput
              id="settings-pin"
              label="Nuevo PIN (1 a 4 dígitos)"
              value={pin}
              onChange={(nextPin) => {
                setPin(nextPin);
                if (pinInvalid) setPinInvalid(false);
              }}
              required
              errorId={pinStatus?.type === 'error' ? 'settings-pin-feedback' : undefined}
              ariaInvalid={pinInvalid}
              inputRef={pinRef}
              testId="settings-pin"
            />

            {pinStatus ? (
              <div
                id="settings-pin-feedback"
                role={pinStatus.type === 'error' ? 'alert' : 'status'}
                aria-live="polite"
                className={`flex items-start gap-2 rounded-md border p-3 text-sm ${
                  pinStatus.type === 'error'
                    ? 'border-[#FCA5A5] bg-[#FEE2E2] text-[#991B1B]'
                    : 'border-[#86EFAC] bg-[#DCFCE7] text-[#14532D]'
                }`}
              >
                {pinStatus.type === 'error' ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{pinStatus.text}</span>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={pinSaving}
              data-testid="settings-pin-save"
              className="btn-press hover-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-60"
            >
              {pinSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <KeyRound className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{pinSaving ? 'Guardando…' : 'Guardar nuevo PIN'}</span>
            </button>
          </form>
        </section>

        {/* Exportación a Excel */}
        <section className="flex flex-col justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Exportar inventario a Excel
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Descarga el padrón actualizado en formato <span className="font-mono-code text-xs">.xlsx</span> incluyendo las columnas originales más{' '}
              <strong>N° FOTOS</strong> y <strong>ESTADO FOTOS</strong> (Pendiente / Parcial / Completo).
            </p>
          </div>

          <div className="mt-5">
            <a
              href="/api/admin/export"
              download="inventario-patrimonial.xlsx"
              data-testid="export-excel"
              className="btn-press hover-primary inline-flex min-h-[48px] items-center justify-center gap-2 rounded-md bg-[var(--brand-primary)] px-5 text-sm font-semibold text-white"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Descargar Excel (.xlsx)</span>
            </a>
          </div>
        </section>

        {/* Cambio de contraseña admin */}
        <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Contraseña de administrador
              </h2>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                Actualiza la clave de acceso al panel administrativo (mínimo 8 caracteres).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPasswords((prev) => !prev)}
              aria-pressed={showPasswords}
              className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[var(--border-default)] px-3.5 text-xs font-semibold text-[var(--text-primary)]"
            >
              {showPasswords ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ocultar contraseñas</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Mostrar contraseñas</span>
                </>
              )}
            </button>
          </div>

          <form onSubmit={handlePasswordSubmit} noValidate className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="current-password" className="block text-sm font-medium text-[var(--text-primary)]">
                Contraseña actual
              </label>
              <input
                ref={currentPassRef}
                id="current-password"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="current-password"
                required
                aria-invalid={invalidPassField === 'current' || undefined}
                aria-describedby={passStatus?.type === 'error' && invalidPassField === 'current' ? 'settings-pass-feedback' : undefined}
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  if (invalidPassField === 'current') setInvalidPassField(null);
                }}
                placeholder="Contraseña actual…"
                className="w-full min-h-[44px] rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="new-password" className="block text-sm font-medium text-[var(--text-primary)]">
                Nueva contraseña (mín. 8 caracteres)
              </label>
              <input
                ref={newPassRef}
                id="new-password"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={8}
                aria-invalid={invalidPassField === 'new' || undefined}
                aria-describedby={passStatus?.type === 'error' && invalidPassField === 'new' ? 'settings-pass-feedback' : undefined}
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (invalidPassField === 'new') setInvalidPassField(null);
                }}
                placeholder="Mínimo 8 caracteres…"
                className="w-full min-h-[44px] rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </div>

            {passStatus ? (
              <div
                id="settings-pass-feedback"
                role={passStatus.type === 'error' ? 'alert' : 'status'}
                aria-live="polite"
                className={`sm:col-span-2 flex items-start gap-2 rounded-md border p-3 text-sm ${
                  passStatus.type === 'error'
                    ? 'border-[#FCA5A5] bg-[#FEE2E2] text-[#991B1B]'
                    : 'border-[#86EFAC] bg-[#DCFCE7] text-[#14532D]'
                }`}
              >
                {passStatus.type === 'error' ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{passStatus.text}</span>
              </div>
            ) : null}

            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={passSaving}
                className="btn-press hover-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-60"
              >
                {passSaving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                <span>{passSaving ? 'Actualizando…' : 'Actualizar contraseña'}</span>
              </button>
            </div>
          </form>
        </section>
      </div>
    </AdminLayout>
  );
}
