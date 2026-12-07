import { useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Upload,
} from 'lucide-react';
import { ApiError, api } from '../lib/api';
import type { ImportCommitResponse, ImportPreviewResponse } from '../types/api';
import { AdminLayout } from '../components/ui/AdminLayout';
import { useToast } from '../components/ui/ToastProvider';

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AdminImportPage() {
  const { showToast } = useToast();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [sheet, setSheet] = useState<string>('');
  const [keyColumn, setKeyColumn] = useState<string>('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [commitLoading, setCommitLoading] = useState(false);
  const [commitResult, setCommitResult] = useState<ImportCommitResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runPreview = async (file: File, options?: { sheet?: string; keyColumn?: string }) => {
    setPreviewLoading(true);
    setError(null);
    setCommitResult(null);
    try {
      const res = await api.previewImport(file, options);
      setPreview(res);
      setSheet(res.sheet);
    } catch (err) {
      setPreview(null);
      if (err instanceof ApiError) {
        setError(err.message || 'No se pudo analizar el archivo Excel. Verifica que sea un .xlsx válido.');
      } else {
        setError('Error de conexión al analizar el archivo Excel.');
      }
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleFilePicked = (file: File | undefined) => {
    if (!file) return;
    setSelectedFile(file);
    setKeyColumn('');
    setSheet('');
    void runPreview(file);
  };

  const handleFileChange = (files: FileList | null) => {
    handleFilePicked(files?.[0]);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      setError('Selecciona o arrastra un archivo con extensión .xlsx.');
      return;
    }
    handleFilePicked(file);
  };

  const handleSheetChange = (nextSheet: string) => {
    setSheet(nextSheet);
    if (selectedFile) {
      void runPreview(selectedFile, { sheet: nextSheet, keyColumn: keyColumn || undefined });
    }
  };

  const handleKeyColumnChange = (nextKey: string) => {
    setKeyColumn(nextKey);
    if (selectedFile) {
      void runPreview(selectedFile, { sheet: sheet || undefined, keyColumn: nextKey || undefined });
    }
  };

  const handleCommit = async () => {
    if (!preview) return;
    setCommitLoading(true);
    setError(null);
    try {
      const res = await api.commitImport(preview.importId);
      setCommitResult(res);
      showToast(`Padrón actualizado (${res.totalItems} bienes)`);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(
          err.status === 404 || err.status === 410
            ? 'La vista previa expiró (10 min). Selecciona nuevamente el archivo para importar.'
            : err.message || 'No se pudo confirmar la importación.'
        );
      } else {
        setError('Error de conexión al guardar el padrón importado.');
      }
    } finally {
      setCommitLoading(false);
    }
  };

  return (
    <AdminLayout title="Importar Inventario desde Excel">
      <div className="space-y-5">
        <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            1. Seleccionar archivo Excel (.xlsx)
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            La reimportación conserva las fotografías ya registradas emparejando por código patrimonial o por orden y denominación.
          </p>

          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`mt-4 flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
              isDragging
                ? 'border-[var(--brand-primary)] bg-[#EFF6FF]'
                : 'border-[var(--border-default)] bg-[var(--bg-canvas)]'
            }`}
          >
            <FileSpreadsheet className="h-8 w-8 text-[var(--brand-primary)]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {isDragging
                  ? 'Suelta aquí tu archivo Excel (.xlsx)'
                  : 'Arrastra tu archivo .xlsx aquí o selecciónalo desde tu dispositivo'}
              </p>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Formato admitido: libro de Excel (.xlsx) hasta 20 MB
              </p>
            </div>

            <label
              htmlFor="import-file"
              className="btn-press hover-primary inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--focus-ring)]"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>{selectedFile ? 'Cambiar archivo Excel' : 'Seleccionar archivo .xlsx'}</span>
              <input
                id="import-file"
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                data-testid="import-file"
                onChange={(e) => handleFileChange(e.target.files)}
                className="sr-only"
              />
            </label>

            {selectedFile ? (
              <p className="inline-flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]">
                <FileSpreadsheet className="h-4 w-4 shrink-0 text-[var(--brand-primary)]" aria-hidden="true" />
                <span className="break-all">{selectedFile.name}</span>
                <span className="text-[var(--text-muted)] tabular-nums">
                  ({formatFileSize(selectedFile.size)})
                </span>
              </p>
            ) : null}
          </div>

          {previewLoading ? (
            <div role="status" aria-busy="true" className="mt-4 flex items-center gap-2 text-sm text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Analizando hojas, columnas y bienes…</span>
            </div>
          ) : null}

          {error ? (
            <div role="alert" aria-live="polite" className="mt-4 flex items-start gap-2.5 rounded-md border border-[#FCA5A5] bg-[#FEE2E2] p-3.5 text-sm text-[#991B1B]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}
        </section>

        {preview ? (
          <section
            data-testid="import-preview"
            className="space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  2. Vista previa de importación
                </h2>
                <p className="mt-0.5 text-sm text-[var(--text-secondary)] tabular-nums">
                  Se detectaron <strong className="text-[var(--text-primary)]">{preview.itemCount}</strong> bienes válidos (fila de cabecera {preview.headerRow}).
                </p>
              </div>

              <button
                type="button"
                disabled={commitLoading || preview.itemCount === 0}
                onClick={handleCommit}
                data-testid="import-commit"
                className="btn-press hover-primary inline-flex min-h-[48px] items-center justify-center gap-2 rounded-md bg-[var(--brand-primary)] px-5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {commitLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Importando…</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>Confirmar importación ({preview.itemCount} bienes)</span>
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="import-sheet" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Hoja a importar
                </label>
                <select
                  id="import-sheet"
                  value={sheet}
                  onChange={(e) => handleSheetChange(e.target.value)}
                  className="w-full min-h-[44px] rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-base"
                >
                  {preview.sheets.map((s) => (
                    <option key={s.name} value={s.name} disabled={s.hidden}>
                      {s.name}{s.hidden ? ' (oculta)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {preview.columns.length > 0 ? (
                <div className="space-y-1">
                  <label htmlFor="import-key-column" className="block text-xs font-semibold text-[var(--text-secondary)]">
                    Columna clave (opcional)
                  </label>
                  <select
                    id="import-key-column"
                    value={keyColumn}
                    onChange={(e) => handleKeyColumnChange(e.target.value)}
                    className="w-full min-h-[44px] rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-base"
                  >
                    <option value="">Detección automática</option>
                    {preview.columns.map((col) => (
                      <option key={col.key} value={col.key}>
                        {col.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>

            {preview.warnings.length > 0 ? (
              <div className="rounded-md border border-[#FCD34D] bg-[#FEF3C7] p-3.5 text-sm text-[#78350F]">
                <p className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Advertencias detectadas</span>
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-5">
                  {preview.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {preview.general.length > 0 ? (
              <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3.5">
                <h3 className="text-xs font-semibold tracking-wide text-[var(--text-secondary)] uppercase">
                  Metadatos generales detectados
                </h3>
                <dl className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {preview.general.map((g) => (
                    <div key={g.label} className="min-w-0">
                      <dt className="text-xs text-[var(--text-secondary)]">{g.label}</dt>
                      <dd className="min-w-0 break-words text-sm font-semibold text-[var(--text-primary)]">{g.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}

            {preview.sample.length > 0 ? (
              <div className="overflow-x-auto rounded-md border border-[var(--border-subtle)]">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="bg-[var(--bg-surface-muted)] text-xs font-semibold text-[var(--text-secondary)] uppercase">
                    <tr>
                      <th className="whitespace-nowrap px-3 py-2.5">Orden</th>
                      <th className="whitespace-nowrap px-3 py-2.5">Código patrimonial</th>
                      <th className="min-w-[190px] px-3 py-2.5">Denominación</th>
                      <th className="min-w-[140px] px-3 py-2.5">Marca / Modelo</th>
                      <th className="whitespace-nowrap px-3 py-2.5">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {preview.sample.map((row) => (
                      <tr key={row.id || row.orden}>
                        <td className="font-mono-code whitespace-nowrap px-3 py-2 font-semibold tabular-nums">
                          {row.orden}
                        </td>
                        <td className="font-mono-code whitespace-nowrap px-3 py-2 text-[var(--text-secondary)] tabular-nums">
                          {row.codigoPatrimonial || '—'}
                        </td>
                        <td className="min-w-[190px] px-3 py-2 font-medium text-[var(--text-primary)]">
                          {row.denominacion}
                        </td>
                        <td className="min-w-[140px] px-3 py-2 text-[var(--text-secondary)]">
                          {[row.marca, row.modelo].filter(Boolean).join(' ') || '—'}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-[var(--text-secondary)]">
                          {row.estado || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
        ) : null}

        {commitResult ? (
          <section
            role="status"
            aria-live="polite"
            data-testid="import-result"
            className="rounded-lg border border-[#86EFAC] bg-[#DCFCE7] p-5 text-[#14532D]"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <h2 className="text-base font-bold">Importación completada</h2>
            </div>
            <p className="mt-2 text-sm tabular-nums">
              Total en padrón: <strong>{commitResult.totalItems}</strong> bienes (Creados:{' '}
              <strong>{commitResult.created}</strong> · Actualizados:{' '}
              <strong>{commitResult.updated}</strong> · Sin cambios:{' '}
              <strong>{commitResult.unchanged}</strong>).
            </p>
            <div className="mt-4">
              <Link
                to="/admin"
                className="btn-press inline-flex min-h-[44px] items-center rounded-md bg-[#14532D] px-4 text-sm font-semibold text-white"
              >
                Ir al listado de bienes
              </Link>
            </div>
          </section>
        ) : null}
      </div>
    </AdminLayout>
  );
}
