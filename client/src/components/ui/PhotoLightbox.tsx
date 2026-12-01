import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { ItemImage } from '../../types/api';

interface PhotoLightboxProps {
  images: ItemImage[];
  activeIndex: number | null;
  itemLabel: string;
  onClose: () => void;
  onChangeIndex: (nextIndex: number) => void;
}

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

  const isOpen = activeIndex !== null && images[activeIndex] !== undefined;
  const current = isOpen && activeIndex !== null ? images[activeIndex] : null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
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

  return (
    <dialog
      ref={dialogRef}
      className="lightbox-dialog"
      aria-label={current ? `Fotografía ${activeIndex! + 1} de ${images.length}: ${itemLabel}` : 'Visor de fotografía'}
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
          <div className="relative flex items-center justify-center bg-[#0F172A] p-2 sm:p-4">
            <img
              src={current.url}
              alt={`${itemLabel} — vista ampliada ${activeIndex + 1}`}
              width={1200}
              height={900}
              className="max-h-[70dvh] w-auto max-w-full rounded object-contain"
            />
          </div>
          {images.length > 1 ? (
            <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-4 py-2.5">
              <button
                type="button"
                disabled={activeIndex === 0}
                onClick={() => onChangeIndex(activeIndex - 1)}
                className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[var(--border-default)] px-3 text-sm font-medium text-[var(--text-primary)] disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>Anterior</span>
              </button>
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
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}
