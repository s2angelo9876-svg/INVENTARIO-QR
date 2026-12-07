import { useEffect, useState } from 'react';
import { AlertCircle, Check, Copy, Download, Printer, Wifi } from 'lucide-react';
import { api } from '../lib/api';
import type { NetworkInfoResponse } from '../types/api';
import { AdminLayout } from '../components/ui/AdminLayout';
import { InstitutionalMark } from '../components/ui/InstitutionalMark';
import { useToast } from '../components/ui/ToastProvider';

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function AdminQrPage() {
  const { showToast } = useToast();
  const [network, setNetwork] = useState<NetworkInfoResponse | null>(null);
  const [targetUrl, setTargetUrl] = useState('');
  const [roomLabel, setRoomLabel] = useState('Aula de Innovación Pedagógica — AIP');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getNetworkInfo()
      .then((res) => {
        if (!active) return;
        setNetwork(res);
        setTargetUrl(res.suggestedUrl);
      })
      .catch(() => {
        if (!active) return;
        const fallback = `${window.location.origin}/`;
        setTargetUrl(fallback);
        setError('No se pudo detectar automáticamente la dirección del servidor. Verifica la URL manualmente.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const urlValid = isValidHttpUrl(targetUrl);
  const svgSrc = urlValid ? api.getQrUrl(targetUrl, 'svg') : '';
  const pngHref = urlValid ? api.getQrUrl(targetUrl, 'png') : '#';
  const svgHref = urlValid ? api.getQrUrl(targetUrl, 'svg') : '#';

  const handleCopyUrl = async () => {
    if (!urlValid) return;
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopiedUrl(true);
      showToast('Enlace del inventario copiado', 'info');
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      showToast('No se pudo copiar el enlace', 'error');
    }
  };

  return (
    <AdminLayout title="Código QR Único del Aula" printHideTitle>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 lg:col-span-7 print:hidden">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Dirección pública o de red local
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Un solo código QR sirve para consultar todos los bienes del aula desde cualquier celular con acceso a esta dirección.
          </p>

          {loading ? (
            <div role="status" aria-busy="true" className="h-12 animate-pulse rounded bg-[var(--bg-surface-muted)]" />
          ) : (
            <>
              {network && network.addresses.length > 0 ? (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[var(--text-secondary)]">
                    Interfaces de red detectadas
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {network.addresses.map((addr) => {
                      const candidate = `http://${addr.address}:${network.port}/`;
                      const active = targetUrl === candidate;
                      return (
                        <button
                          key={`${addr.iface}-${addr.address}`}
                          type="button"
                          onClick={() => setTargetUrl(candidate)}
                          className={`btn-press inline-flex min-h-[44px] items-center gap-2 rounded-md border px-3 text-xs font-semibold ${
                            active
                              ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white'
                              : 'hover-surface border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                          }`}
                        >
                          <Wifi className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{addr.iface}:</span>
                          <span className="font-mono-code">{addr.address}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <label htmlFor="qr-target-url" className="block text-sm font-medium text-[var(--text-primary)]">
                  URL codificada en el QR
                </label>
                <div className="flex gap-2">
                  <input
                    id="qr-target-url"
                    type="url"
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={!urlValid && targetUrl.trim().length > 0 ? true : undefined}
                    aria-describedby={!urlValid && targetUrl.trim().length > 0 ? 'qr-url-error' : undefined}
                    value={targetUrl}
                    onChange={(e) => setTargetUrl(e.target.value)}
                    placeholder="https://inventario-qr-bandera.onrender.com/"
                    className="font-mono-code min-w-0 flex-1 min-h-[44px] rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-base text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    disabled={!urlValid}
                    onClick={handleCopyUrl}
                    aria-label="Copiar enlace del QR"
                    className="btn-press hover-surface inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-40"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" aria-hidden="true" />
                        <span>Copiar</span>
                      </>
                    )}
                  </button>
                </div>
                {!urlValid && targetUrl.trim() ? (
                  <p id="qr-url-error" role="alert" className="text-xs font-medium text-[#991B1B]">
                    Ingresa una URL válida que comience por http:// o https://.
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="qr-room-label" className="block text-sm font-medium text-[var(--text-primary)]">
                  Ambiente o aula para el cartel impreso (opcional)
                </label>
                <input
                  id="qr-room-label"
                  type="text"
                  maxLength={90}
                  value={roomLabel}
                  onChange={(e) => setRoomLabel(e.target.value)}
                  placeholder="Ej. Aula de Innovación Pedagógica — AIP"
                  className="w-full min-h-[44px] rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-base text-[var(--text-primary)]"
                />
              </div>

              {error ? (
                <div role="status" className="flex items-start gap-2 rounded-md border border-[#FCD34D] bg-[#FEF3C7] p-3 text-sm text-[#78350F]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2.5 pt-2">
                <a
                  href={pngHref}
                  download="inventario-qr.png"
                  data-testid="qr-download-png"
                  aria-disabled={!urlValid}
                  onClick={(e) => {
                    if (!urlValid) e.preventDefault();
                  }}
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white ${
                    urlValid ? 'btn-press hover-primary' : 'cursor-not-allowed opacity-40'
                  }`}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Descargar PNG</span>
                </a>

                <a
                  href={svgHref}
                  download="inventario-qr.svg"
                  data-testid="qr-download-svg"
                  aria-disabled={!urlValid}
                  onClick={(e) => {
                    if (!urlValid) e.preventDefault();
                  }}
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--text-primary)] ${
                    urlValid ? 'btn-press hover-surface' : 'cursor-not-allowed opacity-40'
                  }`}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Descargar SVG</span>
                </a>

                <button
                  type="button"
                  disabled={!urlValid}
                  onClick={() => window.print()}
                  className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  <span>Imprimir cartel</span>
                </button>
              </div>
            </>
          )}
        </section>

        {/* Vista previa e impresión del cartel institucional */}
        <section className="flex flex-col items-center justify-center overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-center lg:col-span-5 print:col-span-12 print:mx-auto print:min-h-[82dvh] print:max-w-lg print:border-2 print:border-[#1E3A5F]">
          <div className="h-1.5 w-full bg-[var(--brand-crimson)]" aria-hidden="true" />
          <div className="flex w-full flex-col items-center p-6 print:p-8">
            <div className="flex items-center gap-2.5">
              <InstitutionalMark className="h-9 w-9 shrink-0 print:h-11 print:w-11" />
              <div className="text-left">
                <p className="text-xs font-bold text-[var(--text-primary)] print:text-sm">
                  I.E. Bandera del Perú
                </p>
                <p className="text-[11px] font-semibold text-[var(--brand-crimson)] print:text-xs">
                  UGEL Pisco · Control Patrimonial
                </p>
              </div>
            </div>

            <h2 className="mt-4 text-lg font-bold text-[var(--text-primary)] print:text-2xl">
              Consulta de Inventario Patrimonial
            </h2>
            {roomLabel.trim() ? (
              <p className="mt-1 rounded-md bg-[var(--bg-surface-muted)] px-3 py-1 text-xs font-semibold text-[var(--brand-primary)] print:text-sm">
                {roomLabel.trim()}
              </p>
            ) : null}

            <div className="mt-4 rounded-lg border border-[var(--border-default)] bg-white p-4">
              {urlValid ? (
                <img
                  src={svgSrc}
                  alt={`Código QR para ${targetUrl}`}
                  width={260}
                  height={260}
                  data-testid="qr-image"
                  className="h-60 w-60 object-contain print:h-72 print:w-72"
                />
              ) : (
                <div className="flex h-60 w-60 items-center justify-center rounded bg-[var(--bg-surface-muted)] px-4 text-sm text-[var(--text-secondary)]">
                  URL inválida para generar el QR
                </div>
              )}
            </div>

            <p className="font-mono-code mt-3 max-w-full break-all text-xs text-[var(--text-secondary)] print:text-sm">
              {targetUrl}
            </p>

            <ol className="mt-4 w-full max-w-xs space-y-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-left text-xs text-[var(--text-secondary)] print:max-w-sm print:text-sm">
              <li>
                <strong className="text-[var(--text-primary)]">1.</strong> Escanea este código QR con la cámara de tu celular.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">2.</strong> Escribe el N° de orden o código patrimonial de 12 dígitos.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">3.</strong> Ingresa el PIN institucional para ver la ficha y fotos.
              </li>
            </ol>
          </div>
        </section>
      </div>
    </AdminLayout>
  );
}
