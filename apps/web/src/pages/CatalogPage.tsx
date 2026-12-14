import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { BPM_MAX, BPM_MIN, catalogQuerySchema, CATALOG_SORTS, type CatalogSort, type KeyMode, type KeyRoot } from '@beats/shared';
import { Button, ButtonLink } from '../components/Button';
import { EmptyState, ErrorState, Skeleton } from '../components/Feedback';
import { Checkbox, Input, Select } from '../components/Form';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/Page';
import { Pagination } from '../components/Pagination';
import { BeatList } from '../features/catalog/BeatRow';
import { useCatalog, useFilterOptions, type CatalogParams } from '../features/catalog/api';
import { useSiteName } from '../features/site/useSiteSettings';
import { formatKeyLabel } from '../lib/format';
import { catalogMeta } from '../lib/routeMeta';
import { Seo } from '../lib/seo';
import s from './CatalogPage.module.css';

const PAGE_SIZE = 20;
const SORT_LABELS: Record<CatalogSort, string> = {
  newest: 'Novedades',
  popular: 'Más populares',
  price_asc: 'Precio: menor a mayor',
  price_desc: 'Precio: mayor a menor',
};

/** Lee los filtros de la URL con el mismo esquema que la API; los valores inválidos se ignoran. */
function readParams(sp: URLSearchParams): CatalogParams {
  const raw: Record<string, string> = Object.fromEntries(sp);
  let parsed = catalogQuerySchema.safeParse(raw);
  for (let i = 0; !parsed.success && i < 10; i++) {
    for (const issue of parsed.error.issues) delete raw[String(issue.path[0])];
    if (!parsed.error.issues.length) break;
    parsed = catalogQuerySchema.safeParse(raw);
  }
  const p = parsed.success ? parsed.data : catalogQuerySchema.parse({});
  return { ...p, pageSize: PAGE_SIZE };
}

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function CatalogPage() {
  const [sp, setSp] = useSearchParams();
  const params = useMemo(() => readParams(sp), [sp]);
  const { data, isPending, isError, error, refetch, isPlaceholderData } = useCatalog(params);
  const options = useFilterOptions();
  const siteName = useSiteName();
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [search, setSearch] = useState(params.q ?? '');
  const debouncedSearch = useDebounced(search.trim(), 300);

  const update = (changes: Record<string, string | number | boolean | undefined | null>, resetPage = true) => {
    const next = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(changes)) {
      if (v === undefined || v === null || v === '' || v === false) next.delete(k);
      else next.set(k, String(v));
    }
    if (resetPage) next.delete('page');
    // Escribir en el buscador no llena el historial; el resto de cambios sí (el botón atrás deshace filtros).
    setSp(next, { replace: 'q' in changes });
  };

  useEffect(() => {
    if ((params.q ?? '') !== debouncedSearch) update({ q: debouncedSearch });
  }, [debouncedSearch]);

  const keyValue = params.keyRoot ? `${params.keyRoot}:${params.keyMode ?? ''}` : '';
  const activeTag = params.tag ? options.tags.find((t) => t.slug === params.tag) : undefined;
  const hasFilters = !!(params.q || params.genre || params.tag || params.keyRoot || params.bpmMin || params.bpmMax || params.availableOnly);

  const clearAll = () => {
    setSearch('');
    setSp(new URLSearchParams(params.sort && params.sort !== 'newest' ? { sort: params.sort } : {}));
  };

  return (
    <>
      <Seo {...catalogMeta()} siteName={siteName} />
      <PageHeader
        eyebrow="Beats"
        title="Todos los beats"
        lead={
          <>
            Filtra por género, tempo y tonalidad y pulsa play para escuchar sin salir de la lista. ¿Buscas algo a medida?{' '}
            <Link to="/servicios-online" className={s.leadLink}>
              Encarga un beat personalizado
            </Link>
            .
          </>
        }
        actions={
          <ButtonLink to="/licencias" variant="secondary" icon="file">
            Licencias
          </ButtonLink>
        }
      />

      <div className="container">
        <div className={s.toolbar} role="search">
          <div className={s.topRow}>
            <label className={s.search}>
              <span className="visually-hidden">Buscar por nombre o etiqueta</span>
              <Icon name="search" size={18} />
              <Input type="search" placeholder="Buscar por nombre o etiqueta…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
            <Button
              className={s.filterToggle}
              icon="filter"
              onClick={() => setFiltersOpen((o) => !o)}
              aria-expanded={filtersOpen}
              aria-controls="filtros"
            >
              Filtros
            </Button>
          </div>

          <div id="filtros" className={[s.filters, filtersOpen && s.open].filter(Boolean).join(' ')}>
            <label className={s.cell} data-on={!!params.genre}>
              <span className="label">Género</span>
              <Select value={params.genre ?? ''} onChange={(e) => update({ genre: e.target.value })}>
                <option value="">Todos</option>
                {options.genres.map((g) => (
                  <option key={g.id} value={g.slug}>
                    {g.name} ({g.beatCount})
                  </option>
                ))}
              </Select>
            </label>
            <label className={s.cell} data-on={!!keyValue}>
              <span className="label">Tonalidad</span>
              <Select
                value={keyValue}
                onChange={(e) => {
                  const [root, mode] = e.target.value.split(':');
                  update({ keyRoot: root || undefined, keyMode: mode || undefined });
                }}
              >
                <option value="">Todas</option>
                {options.keys.map((k) => (
                  <option key={`${k.keyRoot}:${k.keyMode}`} value={`${k.keyRoot}:${k.keyMode}`}>
                    {formatKeyLabel(k.keyRoot as KeyRoot, k.keyMode as KeyMode)}
                  </option>
                ))}
              </Select>
            </label>
            <fieldset className={s.cell} data-on={!!(params.bpmMin || params.bpmMax)}>
              <legend className="label">BPM</legend>
              <div className={s.bpm}>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={BPM_MIN}
                  max={BPM_MAX}
                  placeholder="Mín"
                  aria-label="BPM mínimo"
                  defaultValue={params.bpmMin ?? ''}
                  key={`min-${params.bpmMin ?? ''}`}
                  onBlur={(e) => update({ bpmMin: e.target.value })}
                  onKeyDown={(e) => e.key === 'Enter' && update({ bpmMin: e.currentTarget.value })}
                />
                <span aria-hidden="true">–</span>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={BPM_MIN}
                  max={BPM_MAX}
                  placeholder="Máx"
                  aria-label="BPM máximo"
                  defaultValue={params.bpmMax ?? ''}
                  key={`max-${params.bpmMax ?? ''}`}
                  onBlur={(e) => update({ bpmMax: e.target.value })}
                  onKeyDown={(e) => e.key === 'Enter' && update({ bpmMax: e.currentTarget.value })}
                />
              </div>
            </fieldset>
            <label className={s.cell} data-on={!!params.sort && params.sort !== 'newest'}>
              <span className="label">Ordenar por</span>
              <Select value={params.sort} onChange={(e) => update({ sort: e.target.value === 'newest' ? undefined : e.target.value })}>
                {CATALOG_SORTS.map((o) => (
                  <option key={o} value={o}>
                    {SORT_LABELS[o]}
                  </option>
                ))}
              </Select>
            </label>
            <div className={`${s.cell} ${s.full}`} data-on={!!params.availableOnly}>
              <Checkbox label="Solo disponibles" checked={!!params.availableOnly} onChange={(e) => update({ availableOnly: e.target.checked })} />
            </div>
          </div>
        </div>

        <div className={s.meta}>
          <span aria-live="polite">{data ? `${data.total} ${data.total === 1 ? 'beat' : 'beats'}` : ' '}</span>
          <div className={s.chips}>
            {activeTag && (
              <button className={s.chip} onClick={() => update({ tag: undefined })} aria-label={`Quitar etiqueta ${activeTag.name}`}>
                #{activeTag.name} <Icon name="close" size={14} />
              </button>
            )}
            {hasFilters && (
              <Button size="sm" variant="ghost" onClick={clearAll}>
                Limpiar filtros
              </Button>
            )}
          </div>
        </div>

        {isPending ? (
          <div style={{ display: 'grid', gap: 'var(--s-3)' }}>
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} height={72} />
            ))}
          </div>
        ) : isError ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon="search"
            title="No hay beats con esos filtros"
            action={
              hasFilters && (
                <Button variant="secondary" onClick={clearAll}>
                  Limpiar filtros
                </Button>
              )
            }
          >
            Prueba a ampliar el rango de BPM o a quitar algún filtro.
          </EmptyState>
        ) : (
          <div className={isPlaceholderData ? s.fetching : undefined}>
            <BeatList beats={data.items} />
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              onChange={(page) => {
                update({ page: page > 1 ? page : undefined }, false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </div>
        )}
      </div>
    </>
  );
}
