import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Clock,
  FileSpreadsheet,
  Image as ImageIcon,
  Layers,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { ItemsListResponse, PhotoFilter } from '../types/api';
import { AdminLayout } from '../components/ui/AdminLayout';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ItemDetailPanel } from '../components/ItemDetailPanel';

const PAGE_SIZE = 50;

function parsePhotoFilter(raw: string | null): PhotoFilter {
  if (raw === 'none' || raw === 'partial' || raw === 'complete') return raw;
  return 'all';
}

export function AdminItemsPage() {
  const { id: selectedId } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  const debouncedQ = searchParams.get('q') ?? '';
  const photoFilter = parsePhotoFilter(searchParams.get('photos'));
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);

  const [queryInput, setQueryInput] = useState(debouncedQ);
  const [data, setData] = useState<ItemsListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  // Sync local input when URL changes externally (e.g. back button)
  useEffect(() => {
    setQueryInput(debouncedQ);
  }, [debouncedQ]);

  // 200ms debounce on live search
  useEffect(() => {
    const trimmed = queryInput.trim();
    if (trimmed === debouncedQ) return;

    const timer = window.setTimeout(() => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (trimmed) {
            next.set('q', trimmed);
          } else {
            next.delete('q');
          }
          next.delete('page');
          return next;
        },
        { replace: true }
      );
    }, 200);

    return () => window.clearTimeout(timer);
  }, [queryInput, debouncedQ, setSearchParams]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    api
      .getAdminItems({
        q: debouncedQ,
        photos: photoFilter,
        page,
        pageSize: PAGE_SIZE,
      })
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {
        if (active) setError('No se pudo cargar el listado de bienes.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [debouncedQ, photoFilter, page, refreshTick]);

  const handleMutated = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  const updateFilterParam = (nextFilter: PhotoFilter) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (nextFilter !== 'all') {
          next.set('photos', nextFilter);
        } else {
          next.delete('photos');
        }
        next.delete('page');
        return next;
      },
      { replace: true }
    );
  };

  const updatePageParam = (nextPage: number) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (nextPage > 1) {
          next.set('page', String(nextPage));
        } else {
          next.delete('page');
        }
        return next;
      },
      { replace: true }
    );
  };

  const handleClearFilters = () => {
    setQueryInput('');
    setSearchParams({}, { replace: true });
  };

  const totalItemsAll = data
    ? data.counts.none + data.counts.partial + data.counts.complete
    : 0;
  const withAnyPhoto = data ? data.counts.partial + data.counts.complete : 0;
  const progressPercent = totalItemsAll > 0 ? Math.round((withAnyPhoto / totalItemsAll) * 100) : 0;
  const completePercent =
    totalItemsAll > 0 ? Math.round(((data?.counts.complete ?? 0) / totalItemsAll) * 100) : 0;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  const currentSearchString = searchParams.toString();
  const querySuffix = currentSearchString ? `?${currentSearchString}` : '';

  const neighborNav = useMemo(() => {
    if (!selectedId || !data || data.items.length === 0) {
      return { prevHref: null, nextHref: null, positionText: null };
    }
    const idx = data.items.findIndex((it) => it.id === selectedId);
    if (idx === -1) {
      return { prevHref: null, nextHref: null, positionText: null };
    }
    const prevItem = idx > 0 ? data.items[idx - 1] : null;
    const nextItem = idx < data.items.length - 1 ? data.items[idx + 1] : null;
    return {
      prevHref: prevItem ? `/admin/items/${prevItem.id}${querySuffix}` : null,
      nextHref: nextItem ? `/admin/items/${nextItem.id}${querySuffix}` : null,
      positionText: `${idx + 1} de ${data.items.length} en esta página`,
    };
  }, [selectedId, data, querySuffix]);

  const showListOnMobile = !selectedId;

  const filterChips: Array<{
    key: PhotoFilter;
    label: string;
    count: number;
    icon: typeof Layers;
    activeClasses: string;
    idleClasses: string;
  }> = [
    {
      key: 'all',
      label: 'Total padrón',
      count: totalItemsAll,
      icon: Layers,
      activeClasses: 'border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white',
      idleClasses:
        'hover-surface border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]',
    },
    {
      key: 'none',
      label: 'Pendiente 0/4',
      count: data?.counts.none ?? 0,
      icon: CircleDashed,
      activeClasses: 'border-[#334155] bg-[#334155] text-white',
      idleClasses: 'hover-surface border-[#CBD5E1] bg-[#F1F5F9] text-[#334155]',
    },
    {
      key: 'partial',
      label: 'Parcial 1–3',
      count: data?.counts.partial ?? 0,
      icon: Clock,
      activeClasses: 'border-[#B45309] bg-[#B45309] text-white',
      idleClasses: 'border-[#FCD34D] bg-[#FEF3C7] text-[#78350F]',
    },
    {
      key: 'complete',
      label: 'Completo 4/4',
      count: data?.counts.complete ?? 0,
      icon: CheckCircle2,
      activeClasses: 'border-[#15803D] bg-[#15803D] text-white',
      idleClasses: 'border-[#86EFAC] bg-[#DCFCE7] text-[#14532D]',
    },
  ];

  return (
    <AdminLayout title="Padrón de Bienes Patrimoniales">
      {/* Progreso fotográfico y filtros rápidos */}
      <section
        aria-label="Resumen fotográfico y filtros rápidos"
        className="mb-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar por estado fotográfico">
            {filterChips.map((chip) => {
              const Icon = chip.icon;
              const isActive = photoFilter === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => updateFilterParam(chip.key)}
                  data-testid={`filter-chip-${chip.key}`}
                  className={`btn-press inline-flex min-h-[40px] items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold tabular-nums ${
                    isActive ? chip.activeClasses : chip.idleClasses
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{chip.label}:</span>
                  <span>{chip.count}</span>
                </button>
              );
            })}
          </div>

          {loading && data ? (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]"
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span>Actualizando…</span>
            </span>
          ) : null}
        </div>

        {totalItemsAll > 0 ? (
          <div className="mt-3 border-t border-[var(--border-subtle)] pt-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                Avance del registro fotográfico{debouncedQ ? ' (según búsqueda)' : ''}
              </span>
              <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                {progressPercent}% con fotos ({withAnyPhoto}/{totalItemsAll}) · {completePercent}% completos
              </span>
            </div>
            <div
              className="mt-1.5 flex h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]"
              role="progressbar"
              aria-label="Porcentaje de bienes con fotografías"
              aria-valuenow={progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full bg-[#15803D] transition-[width] duration-300"
                style={{ width: `${completePercent}%` }}
              />
              <div
                className="h-full bg-[#D97706] transition-[width] duration-300"
                style={{ width: `${Math.max(0, progressPercent - completePercent)}%` }}
              />
            </div>
          </div>
        ) : null}
      </section>

      <div className={selectedId ? 'grid grid-cols-1 gap-5 lg:grid-cols-12' : 'block'}>
        {/* Columna de lista y filtros */}
        <section
          aria-label="Lista de bienes"
          aria-busy={loading}
          className={`${showListOnMobile ? 'block' : 'hidden lg:block'} ${
            selectedId ? 'lg:col-span-6 xl:col-span-7' : ''
          } space-y-3`}
        >
          {/* Barra de filtro en vivo */}
          <div className="flex flex-col gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1 space-y-1">
              <label htmlFor="items-search" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Buscar por orden, código, denominación, marca o serie
              </label>
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                <input
                  id="items-search"
                  type="search"
                  autoComplete="off"
                  spellCheck={false}
                  enterKeyHint="search"
                  value={queryInput}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder="Ej. LAPTOP XO, 188, 050000021750…"
                  data-testid="items-search"
                  className="w-full min-h-[44px] rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] py-2 pr-12 pl-9 text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                />
                {queryInput ? (
                  <button
                    type="button"
                    onClick={() => setQueryInput('')}
                    aria-label="Limpiar búsqueda"
                    className="btn-press hover-surface absolute right-0.5 flex h-11 w-11 items-center justify-center rounded-md text-[var(--text-secondary)]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>

            <div className="w-full space-y-1 sm:w-52">
              <label htmlFor="items-filter-photos" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Estado fotográfico
              </label>
              <select
                id="items-filter-photos"
                value={photoFilter}
                onChange={(e) => updateFilterParam(parsePhotoFilter(e.target.value))}
                data-testid="items-filter-photos"
                className="w-full min-h-[44px] rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-base text-[var(--text-primary)]"
              >
                <option value="all">Todas</option>
                <option value="none">Pendiente (0/4)</option>
                <option value="partial">Parcial (1–3/4)</option>
                <option value="complete">Completo (4/4)</option>
              </select>
            </div>
          </div>

          {error ? (
            <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-[#FCA5A5] bg-[#FEE2E2] p-4 text-sm text-[#991B1B]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}

          {loading && !data ? (
            <div role="status" aria-busy="true" aria-label="Cargando bienes" className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="h-14 animate-pulse rounded bg-[var(--bg-surface-muted)]" />
              ))}
            </div>
          ) : data && data.items.length === 0 ? (
            <div role="status" className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-10 text-center">
              <FileSpreadsheet className="mx-auto h-10 w-10 text-[var(--text-muted)]" aria-hidden="true" />
              <h2 className="mt-3 text-base font-semibold text-[var(--text-primary)]">
                {totalItemsAll === 0 ? 'Aún no hay bienes importados' : 'No hay resultados para este filtro'}
              </h2>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                {totalItemsAll === 0
                  ? 'Importa el archivo Excel del inventario institucional para comenzar a registrar fotografías.'
                  : 'Prueba con otro término de búsqueda o restablece el filtro fotográfico.'}
              </p>
              <div className="mt-4 flex justify-center gap-3">
                {totalItemsAll === 0 ? (
                  <Link
                    to="/admin/importar"
                    className="btn-press hover-primary inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white"
                  >
                    <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                    <span>Importar Excel</span>
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="btn-press hover-surface inline-flex min-h-[44px] items-center rounded-md border border-[var(--border-default)] px-4 text-sm font-semibold text-[var(--text-primary)]"
                  >
                    Limpiar filtros
                  </button>
                )}
              </div>
            </div>
          ) : data ? (
            <>
              <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                <ul className="divide-y divide-[var(--border-subtle)]">
                  {data.items.map((item) => {
                    const isSelected = selectedId === item.id;
                    const metaSubtitle =
                      [item.marca, item.modelo, item.serie ? `Serie: ${item.serie}` : '']
                        .filter(Boolean)
                        .join(' · ') || 'Sin detalles de marca/modelo';
                    return (
                      <li key={item.id}>
                        <Link
                          to={`/admin/items/${item.id}${querySuffix}`}
                          data-testid="item-row"
                          data-orden={item.orden}
                          aria-current={isSelected ? 'true' : undefined}
                          className={`flex min-h-[44px] items-start justify-between gap-3 px-4 py-3 text-left transition-colors ${
                            isSelected
                              ? 'bg-[#EFF6FF] ring-1 ring-inset ring-[#93C5FD]'
                              : 'hover-surface bg-[var(--bg-surface)]'
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            {item.thumbUrl ? (
                              <img
                                src={item.thumbUrl}
                                alt=""
                                width={48}
                                height={48}
                                loading="lazy"
                                className="h-12 w-12 shrink-0 rounded border border-[var(--border-subtle)] object-cover"
                              />
                            ) : (
                              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-muted)]">
                                <ImageIcon className="h-5 w-5" aria-hidden="true" />
                              </div>
                            )}

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono-code text-xs font-bold text-[var(--brand-primary)]">
                                  N° {item.orden}
                                </span>
                                <span className="font-mono-code text-xs text-[var(--text-secondary)]">
                                  {item.codigoPatrimonial || 'Sin código'}
                                </span>
                              </div>
                              <p className="mt-0.5 break-words text-sm font-semibold text-[var(--text-primary)]">
                                {item.denominacion}
                              </p>
                              <p
                                title={metaSubtitle}
                                className="mt-0.5 truncate text-xs text-[var(--text-secondary)]"
                              >
                                {metaSubtitle}
                              </p>
                            </div>
                          </div>

                          <div className="shrink-0 pt-0.5">
                            <StatusBadge imageCount={item.imageCount} />
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {totalPages > 1 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm">
                  <span className="text-[var(--text-secondary)] tabular-nums">
                    Mostrando página {page} de {totalPages} ({data.total} bienes)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => updatePageParam(Math.max(1, page - 1))}
                      className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-1 rounded-md border border-[var(--border-default)] px-3.5 font-medium text-[var(--text-primary)] disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                      <span>Anterior</span>
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => updatePageParam(Math.min(totalPages, page + 1))}
                      className="btn-press hover-surface inline-flex min-h-[44px] items-center gap-1 rounded-md border border-[var(--border-default)] px-3.5 font-medium text-[var(--text-primary)] disabled:opacity-40"
                    >
                      <span>Siguiente</span>
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ) : null}
            </>
          ) : null}
        </section>

        {/* Columna de detalle y fotos */}
        {selectedId ? (
          <section aria-label="Detalle del bien seleccionado" className="lg:col-span-6 xl:col-span-5">
            <ItemDetailPanel
              itemId={selectedId}
              backHref={`/admin${querySuffix}`}
              prevHref={neighborNav.prevHref}
              nextHref={neighborNav.nextHref}
              positionText={neighborNav.positionText}
              onItemMutated={handleMutated}
            />
          </section>
        ) : null}
      </div>
    </AdminLayout>
  );
}
