import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Pencil,
  Save,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import { ApiError, api } from '../lib/api';
import type { ItemDetail } from '../types/api';
import { PhotoLightbox } from './ui/PhotoLightbox';
import { StatusBadge } from './ui/StatusBadge';

interface ItemDetailPanelProps {
  itemId: string;
  backHref: string;
  onItemMutated: () => void;
}

const MAX_IMAGES = 4;

export function ItemDetailPanel({ itemId, backHref, onItemMutated }: ItemDetailPanelProps) {
  const [item, setItem] = useState<ItemDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [limitMsg, setLimitMsg] = useState<string | null>(null);
  const [busyImageId, setBusyImageId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const [editing, setEditing] = useState(false);
  const [draftFields, setDraftFields] = useState<Record<string, string>>({});
  const [savingFields, setSavingFields] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    setPhotoError(null);
    setLimitMsg(null);
    setConfirmDeleteId(null);
    setEditing(false);
    setSaveFeedback(null);
    setLightboxIndex(null);

    api
      .getAdminItem(itemId)
      .then((data) => {
        if (!active) return;
        setItem(data);
        const initialDraft: Record<string, string> = {};
        for (const f of data.fields) {
          initialDraft[f.label] = f.value;
        }
        setDraftFields(initialDraft);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) {
          setLoadError('No se encontró el bien solicitado.');
        } else {
          setLoadError('No se pudo cargar el detalle del bien.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [itemId]);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !item) return;
    const files = Array.from(fileList);

    if (galleryInputRef.current) galleryInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';

    setPhotoError(null);
    setConfirmDeleteId(null);

    if (item.images.length + files.length > MAX_IMAGES) {
      setLimitMsg(
        `No puedes superar el límite de ${MAX_IMAGES} fotografías (tienes ${item.images.length} y seleccionaste ${files.length}).`
      );
      return;
    }

    setLimitMsg(null);
    setUploading(true);

    try {
      const res = await api.uploadItemImages(item.id, files);
      setItem((prev) => (prev ? { ...prev, images: res.images } : prev));
      onItemMutated();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409 || err.code === 'LIMITE_IMAGENES') {
          setLimitMsg(`Límite máximo de ${MAX_IMAGES} fotografías alcanzado.`);
        } else if (err.status === 415) {
          setPhotoError('Formato no admitido. Usa únicamente imágenes JPG, PNG o WebP.');
        } else {
          setPhotoError('No se pudieron subir las fotografías. Intenta nuevamente.');
        }
      } else {
        setPhotoError('Error de conexión al subir las fotografías.');
      }
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteClick = async (imageId: string) => {
    if (!item) return;
    if (confirmDeleteId !== imageId) {
      setConfirmDeleteId(imageId);
      return;
    }

    setBusyImageId(imageId);
    setPhotoError(null);
    setLimitMsg(null);
    setConfirmDeleteId(null);
    try {
      await api.deleteItemImage(item.id, imageId);
      setItem((prev) => {
        if (!prev) return prev;
        const filtered = prev.images
          .filter((img) => img.id !== imageId)
          .map((img, idx) => ({ ...img, order: idx }));
        return { ...prev, images: filtered };
      });
      onItemMutated();
    } catch {
      setPhotoError('No se pudo eliminar la fotografía.');
    } finally {
      setBusyImageId(null);
    }
  };

  const handleMoveImage = async (index: number, direction: -1 | 1) => {
    if (!item) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= item.images.length) return;

    const reordered = [...item.images];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);
    const orderedIds = reordered.map((img) => img.id);

    setBusyImageId(moved.id);
    setConfirmDeleteId(null);
    setPhotoError(null);
    try {
      const res = await api.reorderItemImages(item.id, orderedIds);
      setItem((prev) => (prev ? { ...prev, images: res.images } : prev));
      onItemMutated();
    } catch {
      setPhotoError('No se pudo actualizar el orden de las fotografías.');
    } finally {
      setBusyImageId(null);
    }
  };

  const handleSaveFields = async (e: FormEvent) => {
    e.preventDefault();
    if (!item) return;
    setSavingFields(true);
    setSaveFeedback(null);
    try {
      const updated = await api.updateAdminItem(item.id, draftFields);
      setItem(updated);
      setEditing(false);
      setSaveFeedback('Datos del bien actualizados.');
      onItemMutated();
    } catch {
      setSaveFeedback('No se pudieron guardar los cambios.');
    } finally {
      setSavingFields(false);
    }
  };

  if (loading) {
    return (
      <div role="status" aria-busy="true" aria-label="Cargando detalle del bien" className="space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <div className="h-6 w-32 animate-pulse rounded bg-[var(--bg-surface-muted)]" />
        <div className="h-7 w-3/4 animate-pulse rounded bg-[var(--bg-surface-muted)]" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="aspect-[4/3] animate-pulse rounded bg-[var(--bg-surface-muted)]" />
          <div className="aspect-[4/3] animate-pulse rounded bg-[var(--bg-surface-muted)]" />
        </div>
      </div>
    );
  }

  if (loadError || !item) {
    return (
      <div role="alert" className="rounded-lg border border-[#FCA5A5] bg-[var(--bg-surface)] p-5">
        <p className="font-semibold text-[#991B1B]">{loadError ?? 'Bien no disponible'}</p>
        <Link
          to={backHref}
          className="btn-press hover-surface mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[var(--border-default)] px-3 text-sm font-medium text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Volver a la lista</span>
        </Link>
      </div>
    );
  }

  const imageCount = item.images.length;
  const isAtLimit = imageCount >= MAX_IMAGES;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to={backHref}
            className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[var(--border-default)] px-3.5 text-xs font-semibold text-[var(--text-primary)] lg:hidden"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Volver al listado</span>
          </Link>
          <StatusBadge imageCount={imageCount} max={MAX_IMAGES} />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="font-mono-code rounded border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--text-primary)]">
            Orden N° {item.orden}
          </span>
          {item.codigoPatrimonial ? (
            <span className="font-mono-code rounded border border-[var(--border-default)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
              {item.codigoPatrimonial}
            </span>
          ) : (
            <span className="rounded border border-[#FCD34D] bg-[#FEF3C7] px-2 py-0.5 text-xs font-semibold text-[#78350F]">
              Sin código patrimonial
            </span>
          )}
        </div>

        <h2 className="mt-2 break-words text-lg font-bold text-[var(--text-primary)] sm:text-xl">
          {item.denominacion}
        </h2>
      </div>

      {/* Gestor de fotografías */}
      <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Fotografías del bien
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Máximo {MAX_IMAGES} imágenes (JPG, PNG o WebP).
            </p>
          </div>
          <span
            data-testid="image-count"
            className="font-mono-code rounded-md border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-2.5 py-1 text-sm font-semibold text-[var(--text-primary)] tabular-nums"
          >
            {imageCount}/{MAX_IMAGES}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap gap-2.5">
          <label
            htmlFor="gallery-upload-input"
            className={`btn-press inline-flex min-h-[44px] items-center gap-2 rounded-md px-3.5 text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--focus-ring)] ${
              isAtLimit || uploading
                ? 'cursor-not-allowed bg-[var(--bg-surface-muted)] text-[var(--text-muted)]'
                : 'hover-primary cursor-pointer bg-[var(--brand-primary)] text-white'
            }`}
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{uploading ? 'Subiendo…' : 'Elegir de galería'}</span>
            <input
              ref={galleryInputRef}
              id="gallery-upload-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={isAtLimit || uploading}
              data-testid="image-upload-input"
              onChange={(e) => handleFilesSelected(e.target.files)}
              className="sr-only"
            />
          </label>

          <label
            htmlFor="camera-upload-input"
            className={`btn-press inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[var(--border-default)] px-3.5 text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--focus-ring)] ${
              isAtLimit || uploading
                ? 'cursor-not-allowed bg-[var(--bg-surface-muted)] text-[var(--text-muted)]'
                : 'hover-surface cursor-pointer bg-[var(--bg-surface)] text-[var(--text-primary)]'
            }`}
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            <span>Tomar foto</span>
            <input
              ref={cameraInputRef}
              id="camera-upload-input"
              type="file"
              accept="image/*"
              capture="environment"
              disabled={isAtLimit || uploading}
              onChange={(e) => handleFilesSelected(e.target.files)}
              className="sr-only"
            />
          </label>
        </div>

        {isAtLimit || limitMsg ? (
          <div
            role="status"
            aria-live="polite"
            data-testid="image-limit-msg"
            className="mt-3 flex items-start gap-2 rounded-md border border-[#FCD34D] bg-[#FEF3C7] p-3 text-sm text-[#78350F]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {limitMsg || `Límite de ${MAX_IMAGES}/${MAX_IMAGES} fotografías alcanzado. Elimina una para subir otra.`}
            </span>
          </div>
        ) : null}

        {photoError ? (
          <div
            role="alert"
            aria-live="polite"
            className="mt-3 flex items-start gap-2 rounded-md border border-[#FCA5A5] bg-[#FEE2E2] p-3 text-sm text-[#991B1B]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{photoError}</span>
          </div>
        ) : null}

        {item.images.length > 0 ? (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {item.images.map((img, idx) => {
              const isBusy = busyImageId === img.id;
              const isConfirming = confirmDeleteId === img.id;
              return (
                <div
                  key={img.id}
                  className="flex flex-col overflow-hidden rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                >
                  <button
                    type="button"
                    onClick={() => setLightboxIndex(idx)}
                    aria-label={`Ver fotografía ${idx + 1} en grande`}
                    className="group relative block bg-[var(--bg-surface-muted)]"
                  >
                    <img
                      src={img.thumbUrl}
                      alt={`${item.denominacion} — foto ${idx + 1}`}
                      width={400}
                      height={300}
                      data-testid="image-thumb"
                      className="aspect-[4/3] w-full object-cover"
                    />
                    <span className="font-mono-code absolute top-2 left-2 rounded bg-[#0F172A]/80 px-2 py-0.5 text-xs font-semibold text-white">
                      #{idx + 1}
                    </span>
                    <span className="absolute right-2 bottom-2 flex h-8 w-8 items-center justify-center rounded bg-[#0F172A]/75 text-white">
                      <ZoomIn className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </button>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] p-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={idx === 0 || isBusy}
                        onClick={() => handleMoveImage(idx, -1)}
                        aria-label={`Mover fotografía ${idx + 1} antes`}
                        className="btn-press hover-surface flex h-11 w-11 items-center justify-center rounded-md border border-[var(--border-default)] text-[var(--text-primary)] disabled:opacity-35"
                      >
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === item.images.length - 1 || isBusy}
                        onClick={() => handleMoveImage(idx, 1)}
                        aria-label={`Mover fotografía ${idx + 1} después`}
                        className="btn-press hover-surface flex h-11 w-11 items-center justify-center rounded-md border border-[var(--border-default)] text-[var(--text-primary)] disabled:opacity-35"
                      >
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      {isConfirming ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(null)}
                          className="btn-press hover-surface inline-flex min-h-[44px] items-center rounded-md border border-[var(--border-default)] px-2.5 text-xs font-medium text-[var(--text-secondary)]"
                        >
                          Cancelar
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDeleteClick(img.id)}
                        aria-label={
                          isConfirming
                            ? `Confirmar eliminación de fotografía ${idx + 1}`
                            : `Eliminar fotografía ${idx + 1}`
                        }
                        data-testid="image-delete"
                        className={`btn-press inline-flex min-h-[44px] items-center gap-1.5 rounded-md border px-3 text-xs font-semibold disabled:opacity-50 ${
                          isConfirming
                            ? 'border-[#B91C1C] bg-[#B91C1C] text-white'
                            : 'border-[#FCA5A5] bg-[#FEE2E2] text-[#991B1B]'
                        }`}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isConfirming ? 'Confirmar' : 'Eliminar'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="mt-4 rounded-md border border-dashed border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-4 py-5 text-center text-sm text-[var(--text-secondary)]">
            Sin fotografías aún. Usa &ldquo;Elegir de galería&rdquo; o &ldquo;Tomar foto&rdquo; para comenzar (hasta {MAX_IMAGES}).
          </p>
        )}
      </section>

      {/* Ficha técnica editable */}
      <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            Datos del bien
          </h3>
          {!editing ? (
            <button
              type="button"
              onClick={() => {
                setEditing(true);
                setSaveFeedback(null);
              }}
              className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[var(--border-default)] px-3.5 text-xs font-semibold text-[var(--text-primary)]"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Editar campos</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[var(--border-default)] px-3.5 text-xs font-semibold text-[var(--text-secondary)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cancelar</span>
            </button>
          )}
        </div>

        {saveFeedback ? (
          <div
            role="status"
            aria-live="polite"
            className="mt-3 flex items-center gap-2 rounded-md border border-[#86EFAC] bg-[#DCFCE7] px-3 py-2 text-xs font-medium text-[#14532D]"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{saveFeedback}</span>
          </div>
        ) : null}

        {editing ? (
          <form onSubmit={handleSaveFields} className="mt-4 space-y-3">
            {item.fields.map((field) => {
              const isReadOnly = field.label === 'N° DE ORDEN' || field.label === 'CÓDIGO PATRIMONIAL';
              const isMultiline = field.label === 'OBSERVACIÓN';
              const fieldId = `edit-field-${field.label}`;
              return (
                <div key={field.label} className="space-y-1">
                  <label htmlFor={fieldId} className="block text-xs font-semibold text-[var(--text-secondary)]">
                    {field.label}
                  </label>
                  {isMultiline ? (
                    <textarea
                      id={fieldId}
                      rows={3}
                      value={draftFields[field.label] ?? ''}
                      onChange={(e) =>
                        setDraftFields((prev) => ({ ...prev, [field.label]: e.target.value }))
                      }
                      className="w-full rounded-md border border-[var(--border-default)] px-3 py-2 text-base text-[var(--text-primary)]"
                    />
                  ) : (
                    <input
                      id={fieldId}
                      type="text"
                      disabled={isReadOnly}
                      value={draftFields[field.label] ?? ''}
                      onChange={(e) =>
                        setDraftFields((prev) => ({ ...prev, [field.label]: e.target.value }))
                      }
                      className="w-full min-h-[44px] rounded-md border border-[var(--border-default)] px-3 py-2 text-base text-[var(--text-primary)] disabled:bg-[var(--bg-surface-muted)] disabled:text-[var(--text-secondary)]"
                    />
                  )}
                </div>
              );
            })}
            <button
              type="submit"
              disabled={savingFields}
              className="btn-press hover-primary inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-60"
            >
              {savingFields ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{savingFields ? 'Guardando…' : 'Guardar cambios'}</span>
            </button>
          </form>
        ) : (
          <dl className="mt-3 divide-y divide-[var(--border-subtle)]">
            {item.fields.map((field) => (
              <div key={field.label} className="grid grid-cols-1 gap-1 py-2 sm:grid-cols-3 sm:gap-3">
                <dt className="text-xs font-semibold text-[var(--text-secondary)]">{field.label}</dt>
                <dd className="sm:col-span-2 break-words whitespace-pre-line text-sm text-[var(--text-primary)]">
                  {field.value.trim() ? field.value : '—'}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <PhotoLightbox
        images={item.images}
        activeIndex={lightboxIndex}
        itemLabel={item.denominacion}
        onClose={() => setLightboxIndex(null)}
        onChangeIndex={setLightboxIndex}
      />
    </div>
  );
}
