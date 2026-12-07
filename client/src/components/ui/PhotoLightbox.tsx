import { useEffect, useRef, useState, type TouchEvent } from 'react';
import { ChevronLeft, ChevronRight, Loader2, X } from 'lucide-react';
import type { ItemImage } from '../../types/api';

interface PhotoLightboxProps {
  images: ItemImage[];
  activeIndex: number | null;
  itemLabel: string;
  onClose: () => void;
  onChangeIndex: (nextIndex: number) => void;
}

const SWIPE_THRESHOLD_PX = 45;

export function PhotoLightbox({
  images,
  activeIndex,
  itemLabel,
  onClose,
  onChangeIndex,
}: PhotoLightboxProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const isOpen = activeIndex !== null && images[activeIndex] !== undefined;
  const current = isOpen && activeIndex !== null ? images[activeIndex] : null;
  const [imageLoaded, setImageLoaded] = useState(false);

  useEffect(() => {
    setImageLoaded(false);
  }, [current?.url]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      triggerRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
      closeBtnRef.current?.focus();
    } else if (!isOpen && dialog.open) {
      dialog.close();
      triggerRef.current?.focus();
      triggerRef.current = null;
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || activeIndex === null) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' && activeIndex > 0) {
        onChangeIndex(activeIndex - 1);
      } else if (e.key === 'ArrowRight' && activeIndex < images.length - 1) {
        onChangeIndex(activeIndex + 1);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, activeIndex, images.length, onChangeIndex]);

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (!touchStartRef.current || activeIndex === null) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - touchStartRef.current.x;
    const dy = t.clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    if (Math.abs(dx) < SWIPE_THRESHOLD_PX || Math.abs(dx) <= Math.abs(dy)) return;
    if (dx < 0 && activeIndex < images.length - 1) {
      onChangeIndex(activeIndex + 1);
    } else if (dx > 0 && activeIndex > 0) {
      onChangeIndex(activeIndex - 1);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="lightbox-dialog"
      aria-label={
        current
          ? `Fotografía ${activeIndex! + 1} de ${images.length}: ${itemLabel}`
          : 'Visor de fotografía'
      }
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
    >
      {current && activeIndex !== null ? (
        <div className="flex flex-col bg-[var(--bg-surface)]">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
            <p className="min-w-0 truncate text-sm font-semibold text-[var(--text-primary)] tabular-nums">
              Foto {activeIndex + 1} de {images.length} — {itemLabel}
            </p>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Cerrar visor"
              className="btn-press hover-surface flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-[var(--border-default)] text-[var(--text-primary)]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            style={{ touchAction: 'pan-y' }}
            className="relative flex min-h-[260px] items-center justify-center bg-[#0F172A] p-2 sm:min-h-[360px] sm:p-4"
          >
            {!imageLoaded ? (
              <div
                role="status"
                aria-label="Cargando imagen en alta resolución"
                className="absolute inset-0 flex items-center justify-center text-white/80"
              >
                <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
              </div>
            ) : null}
            <img
              src={current.url}
              alt={`${itemLabel} — vista ampliada ${activeIndex + 1}`}
              width={1200}
              height={900}
              onLoad={() => setImageLoaded(true)}
              onError={() => setImageLoaded(true)}
              className={`max-h-[68dvh] w-auto max-w-full rounded object-contain transition-opacity duration-150 ${
                imageLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </div>

          {images.length > 1 ? (
            <div className="flex flex-col gap-2.5 border-t border-[var(--border-subtle)] px-4 py-3">
              <div className="flex items-center justify-center gap-2 overflow-x-auto">
                {images.map((img, idx) => {
                  const active = idx === activeIndex;
                  return (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => onChangeIndex(idx)}
                      aria-label={`Ver fotografía ${idx + 1}`}
                      aria-current={active ? 'true' : undefined}
                      className={`btn-press relative h-12 w-16 shrink-0 overflow-hidden rounded border-2 transition-opacity ${
                        active
                          ? 'border-[var(--brand-primary)] opacity-100'
                          : 'border-transparent opacity-60 hover:opacity-90'
                      }`}
                    >
                      <img
                        src={img.thumbUrl}
                        alt=""
                        width={96}
                        height={72}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={activeIndex === 0}
                  onClick={() => onChangeIndex(activeIndex - 1)}
                  className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[var(--border-default)] px-3 text-sm font-medium text-[var(--text-primary)] disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Anterior</span>
                </button>
                <span className="hidden text-xs text-[var(--text-muted)] sm:inline">
                  Usa las flechas ← → o desliza en móvil
                </span>
                <button
                  type="button"
                  disabled={activeIndex >= images.length - 1}
                  onClick={() => onChangeIndex(activeIndex + 1)}
                  className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[var(--border-default)] px-3 text-sm font-medium text-[var(--text-primary)] disabled:opacity-40"
                >
                  <span>Siguiente</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}
