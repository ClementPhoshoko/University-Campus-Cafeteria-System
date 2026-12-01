import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  IconAdjustmentsHorizontal,
  IconMap,
  IconSearch,
} from "@tabler/icons-react";
import PageContainer from "../../components/layout/PageContainer.jsx";
import PageHeader from "../../components/layout/PageHeader.jsx";
import CafeteriaCard from "../../components/cards/CafeteriaCard.jsx";
import CafeteriaCardSkeleton from "../../components/cards/CafeteriaCardSkeleton.jsx";
import Pagination from '../../components/ui/Pagination.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { listVendorCategoryCatalog, listVendors } from '../../services/employeeApi.js';
import { refreshImageOnce } from '../../services/imageRefresh.js';
import { useImageRefreshSignal } from '../../hooks/useImageRefreshSignal.js';
import { mapVendorToCafeteriaCard } from '../home/homeTransform.js';
import { heroImage } from "../home/homeData.js";
import { CACHE_TTL, getCache } from '../../services/cache.js';
import { useFetch } from '../../hooks/useFetch.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import '../../components/cards/CardSkeletonShimmer.css';
import "./cafeteria.css";

const DIRECTORY_FILTERS = [
  { id: "all", label: "All" },
  { id: "open", label: "Open Now" },
  { id: "top-rated", label: "Top rated" },
];
const DIRECTORY_PAGE_SIZE = 12;

function directoryRequestKey(search, filter, category, page) {
  return JSON.stringify({ search, filter, category, page });
}

function FilterChip({ active, children, count, onClick }) {
  return (
    <button
      type="button"
      className={`cafeteria_filter-chip${active ? " cafeteria_filter-chip--active" : ""}`}
      onClick={onClick}
      aria-pressed={active}
    >
      {children}
      {count !== undefined && (
        <span className="cafeteria_filter-chip__count">{count}</span>
      )}
    </button>
  );
}

function FilterChipGroup({ activeFilter, onChange, counts, categories, selectedCategory, onCategoryChange }) {
  return (
    <div className="cafeteria_filter-scroll" role="group" aria-label="Cafeteria filters">
      {DIRECTORY_FILTERS.map((filter) => (
        <FilterChip
          key={filter.id}
          active={activeFilter === filter.id}
          count={counts[filter.id]}
          onClick={() => onChange(filter.id)}
        >
          {filter.label}
        </FilterChip>
      ))}
      {categories.map(([category, count]) => (
        <FilterChip
          key={category}
          active={selectedCategory.toLowerCase() === category.toLowerCase()}
          count={count}
          onClick={() => onCategoryChange(category)}
        >
          {category}
        </FilterChip>
      ))}
    </div>
  );
}

function FilterChipSkeletons() {
  return (
    <div className="cafeteria_filter-scroll" role="status" aria-label="Loading cafeteria filters" aria-busy="true">
      {[64, 94, 88, 110, 78, 102].map((width, index) => (
        <span
          key={index}
          className="cafeteria_filter-skeleton-chip home_card-skeleton-shimmer"
          style={{ width }}
        />
      ))}
    </div>
  );
}

export default function CafeteriaPage() {
  const { session } = useAuth();
  const token = session?.access_token;
  const imageRefreshSignal = useImageRefreshSignal();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebounce(query.trim(), 300);
  const [page, setPage] = useState(1);
  const requestedFilter = searchParams.get("filter");
  const [activeFilter, setActiveFilter] = useState(
    DIRECTORY_FILTERS.some((filter) => filter.id === requestedFilter) ? requestedFilter : "all",
  );
  const selectedCategory = searchParams.get("category") || '';
  const [showFilters, setShowFilters] = useState(true);
  useEffect(() => {
    setActiveFilter(
      DIRECTORY_FILTERS.some((filter) => filter.id === requestedFilter) ? requestedFilter : "all",
    );
    setPage(1);
  }, [requestedFilter, selectedCategory]);

  const loadVendorCategories = useCallback(({ signal }) => (
    listVendorCategoryCatalog({ token, signal })
  ), [token]);
  const vendorCategoryFeed = useFetch(loadVendorCategories, {
    cacheKey: token ? 'employee:vendor-category-catalog' : null,
    enabled: Boolean(token),
    staleTime: CACHE_TTL.employeeVendorCategories,
  });

  const requestKey = directoryRequestKey(debouncedQuery, activeFilter, selectedCategory, page);
  const targetRequestKey = directoryRequestKey(query.trim(), activeFilter, selectedCategory, page);
  const directoryCacheKey = `employee:vendor-directory:${requestKey}`;
  const loadDirectory = useCallback(async ({ signal }) => {
    const response = await listVendors({
      page,
      limit: DIRECTORY_PAGE_SIZE,
      search: debouncedQuery,
      filter: activeFilter,
      category: selectedCategory,
      token,
      signal,
      cache: 'no-cache',
    });
    return {
      requestKey,
      cafeterias: (response?.vendors || []).map(mapVendorToCafeteriaCard),
      pagination: response?.pagination || { page, limit: DIRECTORY_PAGE_SIZE, total: 0, totalPages: 1 },
    };
  }, [activeFilter, debouncedQuery, page, requestKey, selectedCategory, token]);
  const directory = useFetch(loadDirectory, {
    cacheKey: directoryCacheKey,
    enabled: Boolean(token),
    staleTime: CACHE_TTL.employeeVendorDirectory,
  });
  const cachedTarget = getCache(`employee:vendor-directory:${targetRequestKey}`)?.data;
  const directoryResult = directory.data?.requestKey === targetRequestKey
    ? directory.data
    : cachedTarget?.requestKey === targetRequestKey ? cachedTarget : null;
  const cafeterias = directoryResult?.cafeterias || [];
  const loading = Boolean(token) && !directoryResult;
  const error = directory.isError && !directoryResult
    ? directory.error?.message || 'Unable to load cafeterias.'
    : null;
  const refreshError = directory.isError && directoryResult
    ? 'Could not refresh cafeteria information. Showing the last loaded data.'
    : null;

  const refreshCafeteriaImage = async (vendorId, failedImage) => {
    if (!token || !vendorId || !failedImage) return;

    try {
      const image = await refreshImageOnce({ url: failedImage, size: 'icon', token, signal: imageRefreshSignal });
      if (!image) {
        console.error(`Unable to refresh cafeteria image for vendor ${vendorId}: no new image URL was returned.`);
        return;
      }
      directory.mutate((current) => current && ({
        ...current,
        cafeterias: current.cafeterias.map((cafeteria) => (
          cafeteria.id === vendorId && cafeteria.image === failedImage
            ? { ...cafeteria, image }
            : cafeteria
        )),
      }));
    } catch (error) {
      if (error?.name === 'AbortError' || error?.code === 'ABORT_ERR') return;
      console.error(`Unable to refresh cafeteria image for vendor ${vendorId}:`, error);
    }
  };

  const categories = useMemo(() => (vendorCategoryFeed.data?.categories || [])
    .map((category) => [category.name, undefined]), [vendorCategoryFeed.data]);
  const visibleCafeterias = cafeterias;
  const directoryPagination = directoryResult?.pagination;
  const counts = { [activeFilter]: directoryPagination?.total || 0 };
  if (selectedCategory) counts[selectedCategory] = directoryPagination?.total || 0;

  const changeFilter = (filter) => {
    setActiveFilter(filter);
    setPage(1);
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      if (filter === 'all') next.delete('filter');
      else next.set('filter', filter);
      return next;
    });
  };

  const changeCategory = (category) => {
    setPage(1);
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      if (selectedCategory.toLowerCase() === category.toLowerCase()) next.delete('category');
      else next.set('category', category);
      return next;
    });
  };

  const clearFilters = () => {
    setQuery('');
    setPage(1);
    setActiveFilter('all');
    setSearchParams({});
  };

  return (
    <PageContainer noPad>
      <div className="cafeteria_hero">
        <img src={heroImage} alt="" className="cafeteria_hero-bg" aria-hidden="true" loading="eager" />
        <div className="cafeteria_hero-inner">
          <div className="cafeteria_hero-left">
            <PageHeader
              eyebrow="Food at work"
              title="Cafeterias"
              subtitle="Discover cafeterias across Merchant Place."
            />
            <div className="cafeteria_search-row">
              <div className="search-field">
                <IconSearch size={18} stroke={1.8} />
                <input
                  type="search"
                  placeholder="Search cafeterias..."
                  aria-label="Search cafeterias"
                  value={query}
                  onChange={(event) => { setQuery(event.target.value); setPage(1); }}
                />
              </div>
              <button
                type="button"
                className="cafeteria_filter-button"
                aria-label="Toggle cafeteria filters"
                aria-expanded={showFilters}
                onClick={() => setShowFilters((visible) => !visible)}
              >
                <IconAdjustmentsHorizontal size={18} stroke={1.8} />
                <span>Filters</span>
              </button>
            </div>
            <div className={`cafeteria_filters-bar${showFilters ? " cafeteria_filters-bar--visible" : ""}`}>
              {vendorCategoryFeed.isLoading && !vendorCategoryFeed.data ? (
                <FilterChipSkeletons />
              ) : (
                <FilterChipGroup
                  activeFilter={activeFilter}
                  onChange={changeFilter}
                  counts={counts}
                  categories={categories}
                  selectedCategory={selectedCategory}
                  onCategoryChange={changeCategory}
                />
              )}
            </div>
          </div>
          <div className="cafeteria_hero-right">
            <div className="cafeteria_map-placeholder" aria-label="Map view placeholder">
              <IconMap size={32} stroke={1.4} />
              <span>Map view coming soon</span>
            </div>
          </div>
        </div>
      </div>

      <main className="cafeteria_page">
        <section className="cafeteria_results" aria-live="polite" aria-label="Cafeteria results">
          {refreshError && <p role="status">{refreshError}</p>}
          <div className="cafeteria_results-heading" aria-live="polite">
            <span>{loading ? 'Loading' : `${directoryPagination?.total || 0} cafeterias`}</span>
            {activeFilter !== 'all' && (
              <span className="cafeteria_results-query">
                {DIRECTORY_FILTERS.find((filter) => filter.id === activeFilter)?.label}
              </span>
            )}
            {query && <span className="cafeteria_results-query">for "{query}"</span>}
            {selectedCategory && <span className="cafeteria_results-query">in {selectedCategory}</span>}
          </div>
          {error ? (
            <div className="cafeteria_empty">
              <h2>Unable to load cafeterias</h2>
              <p>{error}</p>
            </div>
          ) : loading ? (
            <div className="cafeteria_grid" role="status" aria-label="Loading cafeterias">
              {Array.from({ length: 6 }, (_, index) => (
                <CafeteriaCardSkeleton key={index} variant="directory" />
              ))}
            </div>
          ) : visibleCafeterias.length > 0 ? (
            <div className="cafeteria_grid">
              {visibleCafeterias.map((cafeteria) => (
                <CafeteriaCard
                  key={cafeteria.id}
                  {...cafeteria}
                  variant="directory"
                  to={`/cafeterias/${cafeteria.id}`}
                  onImageError={refreshCafeteriaImage}
                />
              ))}
            </div>
          ) : (
            <div className="cafeteria_empty">
              <h2>No cafeterias found</h2>
              <p>Try changing your search or filters.</p>
              <button type="button" className="cafeteria_clear-button" onClick={clearFilters}>
                Clear filters
              </button>
            </div>
          )}
          {!loading && !error && directoryPagination && (
            <Pagination
              currentPage={page}
              totalPages={directoryPagination.totalPages || 1}
              totalItems={directoryPagination.total || 0}
              itemsPerPage={DIRECTORY_PAGE_SIZE}
              label="cafeterias"
              onPageChange={setPage}
            />
          )}
        </section>
      </main>
    </PageContainer>
  );
}
