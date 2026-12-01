import { useEffect, useState } from 'react';
import { AlertCircle, Download, Printer, Wifi } from 'lucide-react';
import { api } from '../lib/api';
import type { NetworkInfoResponse } from '../types/api';
import { AdminLayout } from '../components/ui/AdminLayout';

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function AdminQrPage() {
  const [network, setNetwork] = useState<NetworkInfoResponse | null>(null);
  const [targetUrl, setTargetUrl] = useState('');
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
        setError('No se pudo detectar automáticamente la IP Wi-Fi. Verifica la URL manualmente.');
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

  return (
    <AdminLayout title="Código QR Único del Aula">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 lg:col-span-7">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Dirección de red local (Wi-Fi)
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Un solo código QR sirve para consultar todos los bienes del aula. Los dispositivos deben estar conectados a la misma red Wi-Fi.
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
                          className={`btn-press inline-flex min-h-[40px] items-center gap-2 rounded-md border px-3 text-xs font-semibold ${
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
                <input
                  id="qr-target-url"
                  type="url"
                  autoComplete="off"
                  spellCheck={false}
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                  placeholder="http://192.168.1.10:3000/"
                  className="font-mono-code w-full min-h-[44px] rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-base text-[var(--text-primary)]"
                />
                {!urlValid && targetUrl.trim() ? (
                  <p role="alert" className="text-xs font-medium text-[#991B1B]">
                    Ingresa una URL válida que comience por http:// o https://.
                  </p>
                ) : null}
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
                  className="btn-press hover-primary inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white"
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
                  className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--text-primary)]"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Descargar SVG</span>
                </a>

                <button
                  type="button"
                  disabled={!urlValid}
                  onClick={() => window.print()}
                  className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--text-primary)] disabled:opacity-40"
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  <span>Imprimir cartel</span>
                </button>
              </div>
            </>
          )}
        </section>

        <section className="flex flex-col items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center lg:col-span-5">
          <h2 className="text-lg font-bold text-[var(--text-primary)]">
            Consulta de Inventario Patrimonial
          </h2>
          <p className="mt-1 text-xs font-semibold text-[var(--brand-crimson)]">
            I.E. Bandera del Perú · UGEL Pisco
          </p>

          <div className="mt-4 rounded-lg border border-[var(--border-subtle)] bg-white p-4">
            {urlValid ? (
              <img
                src={svgSrc}
                alt={`Código QR para ${targetUrl}`}
                width={260}
                height={260}
                data-testid="qr-image"
                className="h-64 w-64 object-contain"
              />
            ) : (
              <div className="flex h-64 w-64 items-center justify-center rounded bg-[var(--bg-surface-muted)] px-4 text-sm text-[var(--text-secondary)]">
                URL inválida para generar el QR
              </div>
            )}
          </div>

          <p className="font-mono-code mt-3 max-w-full break-all text-xs text-[var(--text-secondary)]">
            {targetUrl}
          </p>
          <p className="mt-2 text-xs text-[var(--text-secondary)]">
            Escanea desde tu teléfono en la red Wi-Fi del aula e ingresa el N° de orden o código patrimonial y el PIN.
          </p>
        </section>
      </div>
    </AdminLayout>
  );
}
