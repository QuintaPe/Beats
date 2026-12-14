import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { BPM_MAX, BPM_MIN, catalogQuerySchema, CATALOG_SORTS, type CatalogSort, type KeyMode, type KeyRoot } from '@beats/shared';
import { Button, ButtonLink } from '../components/Button';
import { EmptyState, ErrorState, Skeleton } from '../components/Feedback';
import { Input } from '../components/Form';
import { Icon } from '../components/Icon';
import { Pagination } from '../components/Pagination';
import { BeatList } from '../features/catalog/BeatRow';
import { BeatGrid } from '../features/catalog/BeatCard';
import { useCatalog, useFilterOptions, type CatalogParams } from '../features/catalog/api';
import { usePlayer } from '../features/player/PlayerProvider';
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
  const player = usePlayer();
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Vista de resultados (lista de pistas o portadas), recordada en este navegador.
  const [view, setView] = useState<'list' | 'grid'>(() => {
    try {
      return localStorage.getItem('beats:catalog-view') === 'grid' ? 'grid' : 'list';
    } catch {
      return 'list';
    }
  });
  const changeView = (v: 'list' | 'grid') => {
    setView(v);
    try {
      localStorage.setItem('beats:catalog-view', v);
    } catch {
      // Sin almacenamiento (modo privado estricto): la vista vale solo para esta visita.
    }
  };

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
      {/* Cabecera: titular de flyer, cuántos beats hay y reproducir la lista entera. */}
      <section className={s.hero} aria-labelledby="catalogo-titulo">
        <div className={`container ${s.heroGrid}`}>
          <div>
            <p className={s.kicker}>Catálogo{options.genres.length > 0 && ` · ${options.genres.length} estilos`}</p>
            <h1 id="catalogo-titulo" className={s.title}>
              Beats <span className={s.titleHit}>listos para grabar</span>
            </h1>
            <p className={s.lead}>
              Dale al play, encuentra el que te pide letra y llévatelo hoy mismo. ¿Lo quieres hecho para ti?{' '}
              <Link to="/servicios-online" className={s.leadLink}>
                Encarga un beat a medida
              </Link>
              .
            </p>
          </div>
          <div className={s.heroActions}>
            <Button
              variant="primary"
              size="lg"
              icon="play"
              disabled={!data?.items.length}
              onClick={() => data?.items[0] && player.toggle(data.items[0], data.items)}
            >
              Reproducir todo
            </Button>
            <ButtonLink to="/licencias" variant="secondary" size="lg" icon="file">
              Licencias
            </ButtonLink>
          </div>
        </div>
      </section>

      {/* Géneros como pestañas rápidas: el filtro que más se usa, a un clic. */}
      {options.genres.length > 0 && (
        <nav className={s.genresBar} aria-label="Géneros">
          <div className={`container ${s.genres}`}>
            <button type="button" className={s.genre} aria-pressed={!params.genre} onClick={() => update({ genre: undefined })}>
              Todos
            </button>
            {options.genres.map((g) => (
              <button
                key={g.id}
                type="button"
                className={s.genre}
                aria-pressed={params.genre === g.slug}
                onClick={() => update({ genre: params.genre === g.slug ? undefined : g.slug })}
              >
                {g.name}
                <span className={s.genreCount}>{g.beatCount}</span>
              </button>
            ))}
          </div>
        </nav>
      )}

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
            <label className={s.pill} data-on={!!keyValue}>
              <span className={s.pillLabel}>Tono</span>
              <select
                className={s.pillSelect}
                value={keyValue}
                onChange={(e) => {
                  const [root, mode] = e.target.value.split(':');
                  update({ keyRoot: root || undefined, keyMode: mode || undefined });
                }}
              >
                <option value="">Todos</option>
                {options.keys.map((k) => (
                  <option key={`${k.keyRoot}:${k.keyMode}`} value={`${k.keyRoot}:${k.keyMode}`}>
                    {formatKeyLabel(k.keyRoot as KeyRoot, k.keyMode as KeyMode)}
                  </option>
                ))}
              </select>
              <Icon name="chevronDown" size={16} />
            </label>
            <fieldset className={s.pill} data-on={!!(params.bpmMin || params.bpmMax)}>
              <legend className="visually-hidden">Tempo (BPM)</legend>
              <span className={s.pillLabel} aria-hidden="true">
                BPM
              </span>
              <input
                className={s.pillNumber}
                type="number"
                inputMode="numeric"
                min={BPM_MIN}
                max={BPM_MAX}
                placeholder={String(BPM_MIN)}
                aria-label="BPM mínimo"
                defaultValue={params.bpmMin ?? ''}
                key={`min-${params.bpmMin ?? ''}`}
                onBlur={(e) => update({ bpmMin: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && update({ bpmMin: e.currentTarget.value })}
              />
              <span className={s.pillDash} aria-hidden="true">
                –
              </span>
              <input
                className={s.pillNumber}
                type="number"
                inputMode="numeric"
                min={BPM_MIN}
                max={BPM_MAX}
                placeholder={String(BPM_MAX)}
                aria-label="BPM máximo"
                defaultValue={params.bpmMax ?? ''}
                key={`max-${params.bpmMax ?? ''}`}
                onBlur={(e) => update({ bpmMax: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && update({ bpmMax: e.currentTarget.value })}
              />
            </fieldset>
            <label className={s.pill} data-on={!!params.sort && params.sort !== 'newest'}>
              <span className={s.pillLabel}>Orden</span>
              <select
                className={s.pillSelect}
                value={params.sort}
                onChange={(e) => update({ sort: e.target.value === 'newest' ? undefined : e.target.value })}
              >
                {CATALOG_SORTS.map((o) => (
                  <option key={o} value={o}>
                    {SORT_LABELS[o]}
                  </option>
                ))}
              </select>
              <Icon name="chevronDown" size={16} />
            </label>
            <button
              type="button"
              className={s.pill}
              data-on={!!params.availableOnly}
              aria-pressed={!!params.availableOnly}
              onClick={() => update({ availableOnly: !params.availableOnly })}
            >
              <span className={s.dot} aria-hidden="true" />
              Solo disponibles
            </button>
          </div>
        </div>

        <div className={s.meta}>
          <p className={s.count} aria-live="polite">
            {data ? (
              <>
                <strong>{data.total}</strong> {data.total === 1 ? 'beat' : 'beats'}
                {params.genre && options.genres.find((g) => g.slug === params.genre) && (
                  <> de {options.genres.find((g) => g.slug === params.genre)!.name}</>
                )}
              </>
            ) : (
              ' '
            )}
          </p>
          <div className={s.metaEnd}>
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
            <div className={s.views} role="group" aria-label="Vista">
              <button type="button" aria-pressed={view === 'list'} onClick={() => changeView('list')}>
                <Icon name="menu" size={16} /> Lista
              </button>
              <button type="button" aria-pressed={view === 'grid'} onClick={() => changeView('grid')}>
                <Icon name="grid" size={16} /> Portadas
              </button>
            </div>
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
            {view === 'grid' ? <BeatGrid beats={data.items} /> : <BeatList beats={data.items} />}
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
