import { useCallback, useEffect, useState } from 'react';
import { IconArchive, IconArrowLeft, IconCategory, IconChevronDown, IconChevronRight, IconList, IconListCheck, IconPhoto, IconPlus, IconPencil, IconTrash } from '@tabler/icons-react';
import PrimaryButton from '../../components/PrimaryButton.jsx';
import { useConfirm } from '../../components/confirmation/ConfirmProvider.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import SmartImage from '../../components/ui/SmartImage.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import { getCache, invalidateCachePattern, setCache } from '../../services/cache.js';
import { useAuth } from '../../hooks/useAuth.js';
import {
  archiveVendorMenuItem,
  createVendorCatalogItem,
  createVendorMenuCategory,
  deleteVendorMenuCategory,
  listVendorMenuCatalog,
  listVendorMenuCategories,
  listVendorOptionGroups,
  updateVendorMenuCategory,
  updateVendorMenuItem,
  updateVendorOptionGroup,
  uploadVendorMenuItemAsset,
} from '../../services/vendorApi.js';
import { useVendorMenuSummary } from '../../hooks/useVendorMenuSummary.js';
import { formatMoney } from './components/VendorDashboardComponents.jsx';
import { VendorOptionGroupEditor } from './VendorCatalogueConfiguration.jsx';
import VendorMenuItemConfigurationModal from './VendorMenuItemConfigurationModal.jsx';
import { MenuItemModal, CategoryModal } from '../admin/VendorForms.jsx';
import './vendor-menu-management.css';

const PAGE_SIZE = 8;
const MENU_PAGE_CACHE_TTL = 60_000;
const EMPTY_PAGINATION = { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 };

function menuCacheKey(userId, vendorId, collection, page) {
  return `vendor-menu-management:${userId}:${vendorId}:${collection}:${page}`;
}

function PageSkeleton() {
  return <div className="vendor-menu-management__skeleton" role="status" aria-label="Loading menu management">
    <Skeleton className="home_card-skeleton-shimmer" />
    <Skeleton className="home_card-skeleton-shimmer" />
    <Skeleton className="home_card-skeleton-shimmer" />
  </div>;
}

export default function VendorMenuManagementPage({ vendorId, vendorName, onBack, onOpenStock }) {
  const confirm = useConfirm();
  const { session, user } = useAuth();
  const token = session?.access_token;
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [optionGroups, setOptionGroups] = useState([]);
  const [categoriesPage, setCategoriesPage] = useState(1);
  const [itemsPage, setItemsPage] = useState(1);
  const [optionsPage, setOptionsPage] = useState(1);
  const [categoriesPagination, setCategoriesPagination] = useState(EMPTY_PAGINATION);
  const [itemsPagination, setItemsPagination] = useState(EMPTY_PAGINATION);
  const [optionsPagination, setOptionsPagination] = useState(EMPTY_PAGINATION);
  const [categoriesState, setCategoriesState] = useState('loading');
  const [itemsState, setItemsState] = useState('loading');
  const [optionsState, setOptionsState] = useState('loading');
  const [categoriesError, setCategoriesError] = useState('');
  const [itemsError, setItemsError] = useState('');
  const [optionsError, setOptionsError] = useState('');
  const [pageError, setPageError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [showNewItem, setShowNewItem] = useState(false);
  const [configuringItem, setConfiguringItem] = useState(null);
  const [editingOptionGroup, setEditingOptionGroup] = useState(null);
  const [formCategories, setFormCategories] = useState([]);
  const [categoriesExpanded, setCategoriesExpanded] = useState(false);
  const [itemsExpanded, setItemsExpanded] = useState(false);
  const [optionsExpanded, setOptionsExpanded] = useState(false);
  const [categoriesOpened, setCategoriesOpened] = useState(false);
  const [itemsOpened, setItemsOpened] = useState(false);
  const [optionsOpened, setOptionsOpened] = useState(false);
  const { counts, loading: summaryLoading, error: summaryError, refresh: refreshSummary } = useVendorMenuSummary(vendorId, { token });

  function invalidateMenuPages() {
    if (user?.id) invalidateCachePattern(`vendor-menu-management:${user.id}:${vendorId}:`);
  }

  const loadCategories = useCallback(async (page, signal) => {
    if (!vendorId) return;
    const cacheKey = user?.id ? menuCacheKey(user.id, vendorId, 'categories', page) : null;
    const cached = cacheKey ? getCache(cacheKey) : null;
    if (cached && !cached.isStale) {
      setCategories(cached.data.categories || []);
      setCategoriesPagination(cached.data.pagination || EMPTY_PAGINATION);
      setCategoriesState('ready');
      setCategoriesError('');
      return;
    }
    setCategoriesState('loading');
    setCategoriesError('');
    try {
      const response = await listVendorMenuCategories(vendorId, { token, page, limit: PAGE_SIZE, signal });
      if (cacheKey) setCache(cacheKey, response, MENU_PAGE_CACHE_TTL);
      setCategories(response.categories || []);
      setCategoriesPagination(response.pagination || EMPTY_PAGINATION);
      setCategoriesState('ready');
      const lastPage = Math.max(1, response.pagination?.totalPages || 1);
      setCategoriesPage((current) => current > lastPage ? lastPage : current);
    } catch (error) {
      if (!signal?.aborted && error.name !== 'AbortError') {
        setCategoriesError(error.message || 'Could not load categories.');
        setCategoriesState('error');
      }
    }
  }, [token, user?.id, vendorId]);

  const loadItems = useCallback(async (page, signal) => {
    if (!vendorId) return;
    const cacheKey = user?.id ? menuCacheKey(user.id, vendorId, 'items', page) : null;
    const cached = cacheKey ? getCache(cacheKey) : null;
    if (cached && !cached.isStale) {
      setItems(cached.data.catalog || []);
      setItemsPagination(cached.data.pagination || EMPTY_PAGINATION);
      setItemsState('ready');
      setItemsError('');
      return;
    }
    setItemsState('loading');
    setItemsError('');
    try {
      const response = await listVendorMenuCatalog(vendorId, { token, page, limit: PAGE_SIZE, signal });
      if (cacheKey) setCache(cacheKey, response, MENU_PAGE_CACHE_TTL);
      setItems(response.catalog || []);
      setItemsPagination(response.pagination || EMPTY_PAGINATION);
      setItemsState('ready');
      const lastPage = Math.max(1, response.pagination?.totalPages || 1);
      setItemsPage((current) => current > lastPage ? lastPage : current);
    } catch (error) {
      if (!signal?.aborted && error.name !== 'AbortError') {
        setItemsError(error.message || 'Could not load menu items.');
        setItemsState('error');
      }
    }
  }, [token, user?.id, vendorId]);

  const loadOptionGroups = useCallback(async (page, signal) => {
    if (!vendorId) return;
    const cacheKey = user?.id ? menuCacheKey(user.id, vendorId, 'option-groups', page) : null;
    const cached = cacheKey ? getCache(cacheKey) : null;
    if (cached && !cached.isStale) {
      setOptionGroups(cached.data.option_groups || []);
      setOptionsPagination(cached.data.pagination || EMPTY_PAGINATION);
      setOptionsState('ready');
      setOptionsError('');
      return;
    }
    setOptionsState('loading');
    setOptionsError('');
    try {
      const response = await listVendorOptionGroups(vendorId, { token, page, limit: PAGE_SIZE, signal });
      if (cacheKey) setCache(cacheKey, response, MENU_PAGE_CACHE_TTL);
      setOptionGroups(response.option_groups || []);
      setOptionsPagination(response.pagination || EMPTY_PAGINATION);
      setOptionsState('ready');
      const lastPage = Math.max(1, response.pagination?.totalPages || 1);
      setOptionsPage((current) => current > lastPage ? lastPage : current);
    } catch (error) {
      if (!signal?.aborted && error.name !== 'AbortError') {
        setOptionsError(error.message || 'Could not load customer options.');
        setOptionsState('error');
      }
    }
  }, [token, user?.id, vendorId]);

  useEffect(() => {
    if (!vendorId || !categoriesExpanded) return undefined;
    const controller = new AbortController();
    loadCategories(categoriesPage, controller.signal);
    return () => controller.abort();
  }, [categoriesExpanded, categoriesPage, loadCategories, vendorId]);

  useEffect(() => {
    if (!vendorId || !itemsExpanded) return undefined;
    const controller = new AbortController();
    loadItems(itemsPage, controller.signal);
    return () => controller.abort();
  }, [itemsExpanded, itemsPage, loadItems, vendorId]);

  useEffect(() => {
    if (!vendorId || !optionsExpanded) return undefined;
    const controller = new AbortController();
    loadOptionGroups(optionsPage, controller.signal);
    return () => controller.abort();
  }, [optionsExpanded, optionsPage, loadOptionGroups, vendorId]);

  async function loadFormCategories() {
    const first = await listVendorMenuCategories(vendorId, { token, page: 1, limit: 50 });
    const allCategories = first.categories || [];
    for (let page = 2; page <= (first.pagination?.totalPages || 1); page += 1) {
      const response = await listVendorMenuCategories(vendorId, { token, page, limit: 50 });
      allCategories.push(...(response.categories || []));
    }
    setFormCategories(allCategories);
  }

  async function openItemModal(item = null) {
    setPageError('');
    try {
      await loadFormCategories();
      setEditingItem(item);
      setShowNewItem(!item);
    } catch (error) {
      setPageError(error.message || 'Could not load categories for the item form.');
    }
  }

  async function saveItem(payload) {
    setBusy(true);
    setPageError('');
    setNotice('');
    const { image_file: imageFile, ...itemPayload } = payload;
    let saved = false;
    let imageUploadFailed = false;
    try {
      let itemId = editingItem?.id;
      if (editingItem) {
        await updateVendorMenuItem(itemId, itemPayload, { token });
      } else {
        const response = await createVendorCatalogItem(vendorId, itemPayload, { token });
        itemId = response?.menuItem?.id;
      }
      saved = true;
      invalidateMenuPages();
      if (imageFile) {
        if (!itemId) throw new Error('The saved item could not be identified for image upload.');
        imageUploadFailed = true;
        await uploadVendorMenuItemAsset(itemId, imageFile, { token });
      }
      const page = editingItem ? itemsPage : 1;
      if (page !== itemsPage) setItemsPage(page);
      else await loadItems(page);
      await refreshSummary();
      setEditingItem(null);
      setShowNewItem(false);
      setNotice(editingItem ? 'Menu item updated.' : 'Menu item added to the vendor catalogue.');
    } catch (error) {
      if (saved) {
        const page = editingItem ? itemsPage : 1;
        if (page !== itemsPage) setItemsPage(page);
        else await loadItems(page);
        setEditingItem(null);
        setShowNewItem(false);
        setPageError(imageUploadFailed
          ? `The item was saved, but its image could not be uploaded: ${error.message}`
          : `The item was saved, but the list could not be refreshed: ${error.message}`);
      } else {
        setPageError(error.message || 'Could not save this menu item.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveCategory(payload) {
    setBusy(true);
    setPageError('');
    setNotice('');
    try {
      if (editingCategory) {
        await updateVendorMenuCategory(vendorId, editingCategory.id, payload, { token });
      } else {
        await createVendorMenuCategory(vendorId, payload, { token });
      }
      invalidateMenuPages();
      const page = editingCategory ? categoriesPage : 1;
      if (page !== categoriesPage) setCategoriesPage(page);
      else await loadCategories(page);
      if (editingCategory) await loadItems(itemsPage);
      await refreshSummary();
      setEditingCategory(null);
      setShowNewCategory(false);
      setNotice(editingCategory ? 'Category updated.' : 'Category added.');
    } catch (error) {
      setPageError(error.message || 'Could not save this category.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteCategory(category) {
    if (!await confirm({ title: 'Delete this category?', message: `“${category.name}” will be deleted. Items in it will become uncategorized.`, confirmLabel: 'Delete category', tone: 'danger' })) return;
    setBusy(true);
    setPageError('');
    setNotice('');
    try {
      await deleteVendorMenuCategory(vendorId, category.id, { token });
      invalidateMenuPages();
      await loadCategories(categoriesPage);
      await loadItems(itemsPage);
      await refreshSummary();
      setNotice(`${category.name} deleted.`);
    } catch (error) {
      setPageError(error.message || 'Could not delete this category.');
    } finally {
      setBusy(false);
    }
  }

  async function archiveItem(item) {
    if (!await confirm({ title: 'Archive this menu item?', message: `“${item.name}” will no longer be available for future menus.`, confirmLabel: 'Archive item', tone: 'danger' })) return;
    setBusy(true);
    setPageError('');
    setNotice('');
    try {
      await archiveVendorMenuItem(item.id, { token });
      invalidateMenuPages();
      await loadItems(itemsPage);
      await refreshSummary();
      setNotice(`${item.name} archived.`);
    } catch (error) {
      setPageError(error.message || 'Could not archive this menu item.');
    } finally {
      setBusy(false);
    }
  }

  async function archiveOptionGroup(group) {
    if (!await confirm({ title: 'Archive this option group?', message: `“${group.name}” will stop appearing on every item that uses it.`, confirmLabel: 'Archive group', tone: 'danger' })) return;
    setBusy(true);
    setPageError('');
    setNotice('');
    try {
      await updateVendorOptionGroup(vendorId, group.id, { ...group, is_active: false }, { token });
      invalidateMenuPages();
      await loadOptionGroups(optionsPage);
      await refreshSummary();
      setNotice(`${group.name} archived.`);
    } catch (error) {
      setPageError(error.message || 'Could not archive this option group.');
    } finally {
      setBusy(false);
    }
  }

  const initialLoading = summaryLoading && !categories.length && !items.length;

  return <div className="vendor-menu-management">
    <header className="vendor-menu-management__heading">
      <div>
        <p>Manager workspace</p>
        <h2>Menu &amp; categories</h2>
        <span>Manage the reusable menu items and categories for {vendorName || 'your vendor'}.</span>
      </div>
      <div className="vendor-menu-management__heading-actions">
        <PrimaryButton size="sm" disabled={busy} onClick={() => onOpenStock?.()}>Location stock</PrimaryButton>
        <PrimaryButton size="sm" icon={IconArrowLeft} className="primary-btn primary-btn--sm vendor-menu-management__back-button" onClick={onBack}>Back to dashboard</PrimaryButton>
      </div>
    </header>

    {notice && <p className="vendor-menu-management__notice" role="status">{notice}</p>}
    {pageError && <p className="vendor-menu-management__error" role="alert">{pageError}</p>}
    {initialLoading ? <PageSkeleton /> : <>
      <section className="vendor-menu-management__section">
        <header className="vendor-menu-management__section-heading">
          <button type="button" className="vendor-menu-management__accordion-toggle" aria-expanded={categoriesExpanded} onClick={() => { setCategoriesOpened(true); setCategoriesExpanded((current) => !current); }}>
            <div className="vendor-menu-management__section-title">
              <span><IconCategory size={19} /></span>
              <div><h3>Categories</h3><p>Organize your items so customers can browse them easily.</p></div>
            </div>
            <div className="vendor-menu-management__count-chip" aria-label={`${counts.active_categories} active categories`}>
              <span>{summaryLoading ? '…' : counts.active_categories}</span>
              {categoriesExpanded ? <IconChevronDown size={16} /> : <IconChevronRight size={16} />}
            </div>
          </button>
        </header>
        {summaryError && !categoriesExpanded && <p className="vendor-menu-management__inline-error" role="alert">{summaryError}</p>}
        <div className={`vendor-menu-management__accordion-panel${categoriesExpanded ? ' is-open' : ''}`} aria-hidden={!categoriesExpanded} inert={!categoriesExpanded}>
          <div className="vendor-menu-management__accordion-content">
            {categoriesOpened && <>
          <div className="vendor-menu-management__panel-actions">
            <PrimaryButton size="sm" icon={IconPlus} disabled={busy} onClick={() => setShowNewCategory(true)}>Add category</PrimaryButton>
          </div>
          {categoriesState === 'error' && <p className="vendor-menu-management__inline-error" role="alert">{categoriesError} <button type="button" onClick={() => loadCategories(categoriesPage)}>Retry</button></p>}
          {categoriesState === 'loading' && <PageSkeleton />}
          {categoriesState === 'ready' && !categories.length && <p className="vendor-menu-management__empty">No categories yet. Add one to organize your menu items.</p>}
          {categoriesState === 'ready' && categories.length > 0 && <>
            <div className="vendor-menu-management__rows">
              {categories.map((category) => <article className="vendor-menu-management__row" key={category.id}>
                <div className="vendor-menu-management__category-copy">
                  <span className="vendor-menu-management__category-icon"><IconCategory size={19} /></span>
                  <strong>{category.name}</strong>
                </div>
                <div className="vendor-menu-management__actions vendor-menu-item__actions">
                  <button type="button" className="vendor-menu-item__action" disabled={busy} onClick={() => setEditingCategory(category)}><IconPencil size={16} />Edit</button>
                  <button type="button" className="vendor-menu-item__action vendor-menu-item__action--archive" disabled={busy} onClick={() => deleteCategory(category)}><IconTrash size={16} />Delete</button>
                </div>
              </article>)}
            </div>
            <Pagination currentPage={categoriesPagination.page} totalPages={categoriesPagination.totalPages} totalItems={categoriesPagination.total} itemsPerPage={categoriesPagination.limit} label="categories" onPageChange={setCategoriesPage} />
          </>}
            </>}
          </div>
        </div>
      </section>

      <section className="vendor-menu-management__section">
        <header className="vendor-menu-management__section-heading">
          <button type="button" className="vendor-menu-management__accordion-toggle" aria-expanded={itemsExpanded} onClick={() => { setItemsOpened(true); setItemsExpanded((current) => !current); }}>
            <div className="vendor-menu-management__section-title">
              <span><IconList size={19} /></span>
              <div><h3>Menu items</h3><p>Add and maintain the reusable items belonging to this vendor.</p></div>
            </div>
            <div className="vendor-menu-management__count-chip" aria-label={`${counts.active_menu_items} active menu items`}>
              <span>{summaryLoading ? '…' : counts.active_menu_items}</span>
              {itemsExpanded ? <IconChevronDown size={16} /> : <IconChevronRight size={16} />}
            </div>
          </button>
        </header>
        {summaryError && !itemsExpanded && <p className="vendor-menu-management__inline-error" role="alert">{summaryError}</p>}
        <div className={`vendor-menu-management__accordion-panel${itemsExpanded ? ' is-open' : ''}`} aria-hidden={!itemsExpanded} inert={!itemsExpanded}>
          <div className="vendor-menu-management__accordion-content">
            {itemsOpened && <>
          <div className="vendor-menu-management__panel-actions">
            <PrimaryButton size="sm" icon={IconPlus} disabled={busy} onClick={() => openItemModal()}>Add item</PrimaryButton>
          </div>
          {itemsState === 'error' && <p className="vendor-menu-management__inline-error" role="alert">{itemsError} <button type="button" onClick={() => loadItems(itemsPage)}>Retry</button></p>}
          {itemsState === 'loading' && <PageSkeleton />}
          {itemsState === 'ready' && !items.length && <p className="vendor-menu-management__empty">No menu items yet. Add an item to this vendor’s reusable catalogue.</p>}
          {itemsState === 'ready' && items.length > 0 && <>
            <div className="vendor-menu-management__items">
              {items.map((item) => <article className="vendor-menu-management__row" key={item.id}>
                <div className="vendor-menu-management__item-copy">
                  {item.image_url
                    ? <SmartImage className="vendor-menu-management__item-image" src={item.image_url} alt={item.name} loading="lazy" refreshSize="thumb" token={token} />
                    : <span className="vendor-menu-management__item-image vendor-menu-management__item-image--empty" aria-label="No item image"><IconPhoto size={20} /></span>}
                  <div className="vendor-menu-management__item-details">
                    <strong>{item.name}</strong>
                    <span>{item.menu_categories?.name || 'Uncategorized'} · {formatMoney(item.base_price, item.currency)}</span>
                  </div>
                </div>
                <div className="vendor-menu-management__actions vendor-menu-item__actions">
                  <button type="button" className="vendor-menu-item__action" disabled={busy} onClick={() => setConfiguringItem(item)}>Details</button>
                  <button type="button" className="vendor-menu-item__action" disabled={busy} onClick={() => onOpenStock?.(item.id)}>Stock</button>
                  <button type="button" className="vendor-menu-item__action" disabled={busy} onClick={() => openItemModal(item)}><IconPencil size={16} />Edit</button>
                  <button type="button" className="vendor-menu-item__action vendor-menu-item__action--archive" disabled={busy} onClick={() => archiveItem(item)}><IconArchive size={16} />Archive</button>
                </div>
              </article>)}
            </div>
            <Pagination currentPage={itemsPagination.page} totalPages={itemsPagination.totalPages} totalItems={itemsPagination.total} itemsPerPage={itemsPagination.limit} label="menu items" onPageChange={setItemsPage} />
          </>}
            </>}
          </div>
        </div>
      </section>
      <section className="vendor-menu-management__section">
        <header className="vendor-menu-management__section-heading">
          <button type="button" className="vendor-menu-management__accordion-toggle" aria-expanded={optionsExpanded} onClick={() => { setOptionsOpened(true); setOptionsExpanded((current) => !current); }}>
            <div className="vendor-menu-management__section-title">
              <span><IconListCheck size={19} /></span>
              <div><h3>Customer options</h3><p>Create reusable choices such as sizes, extras, and preparation preferences.</p></div>
            </div>
            <div className="vendor-menu-management__count-chip" aria-label={`${counts.active_option_groups ?? 0} active option groups`}>
              <span>{summaryLoading ? '…' : (counts.active_option_groups ?? 0)}</span>
              {optionsExpanded ? <IconChevronDown size={16} /> : <IconChevronRight size={16} />}
            </div>
          </button>
        </header>
        {summaryError && !optionsExpanded && <p className="vendor-menu-management__inline-error" role="alert">{summaryError}</p>}
        <div className={`vendor-menu-management__accordion-panel${optionsExpanded ? ' is-open' : ''}`} aria-hidden={!optionsExpanded} inert={!optionsExpanded}>
          <div className="vendor-menu-management__accordion-content">
            {optionsOpened && <>
              <div className="vendor-menu-management__panel-actions">
                <PrimaryButton size="sm" icon={IconPlus} disabled={busy} onClick={() => setEditingOptionGroup({ isNew: true })}>Add option group</PrimaryButton>
              </div>
              <p className="vendor-menu-management__section-note">Groups are reusable. Editing or archiving one affects every item assigned to it.</p>
              {optionsState === 'error' && <p className="vendor-menu-management__inline-error" role="alert">{optionsError} <button type="button" onClick={() => loadOptionGroups(optionsPage)}>Retry</button></p>}
              {optionsState === 'loading' && <PageSkeleton />}
              {optionsState === 'ready' && !optionGroups.length && <p className="vendor-menu-management__empty">No option groups yet. Create one when customers need to choose item variations.</p>}
              {optionsState === 'ready' && optionGroups.length > 0 && <>
                <div className="vendor-menu-management__items">
                  {optionGroups.map((group) => <article className="vendor-option-group__row" key={group.id}>
                    <div className="vendor-option-group__copy">
                      <strong>{group.name}</strong>
                      <span>{group.selection_type === 'single' ? 'Choose one' : 'Choose multiple'} · {group.is_required ? 'Required' : 'Optional'} · {group.options.length} choices</span>
                      <small>{group.options.map((option) => `${option.name}${Number(option.price_delta) > 0 ? ` (+${Number(option.price_delta).toFixed(2)})` : ''}`).join(' · ')}</small>
                    </div>
                    <div className="vendor-menu-management__actions vendor-menu-item__actions">
                      <button type="button" className="vendor-menu-item__action" disabled={busy} onClick={() => setEditingOptionGroup(group)}><IconPencil size={16} />Edit</button>
                      <button type="button" className="vendor-menu-item__action vendor-menu-item__action--archive" disabled={busy} onClick={() => archiveOptionGroup(group)}><IconTrash size={16} />Archive</button>
                    </div>
                  </article>)}
                </div>
                <Pagination currentPage={optionsPagination.page} totalPages={optionsPagination.totalPages} totalItems={optionsPagination.total} itemsPerPage={optionsPagination.limit} label="option groups" onPageChange={setOptionsPage} />
              </>}
            </>}
          </div>
        </div>
      </section>
    </>}

    {(editingItem || showNewItem) && <MenuItemModal
      item={editingItem}
      categories={formCategories}
      submitting={busy}
      usePrimaryButtons
      title={editingItem ? undefined : 'Add vendor menu item'}
      subtitle={editingItem ? undefined : 'Add this reusable item to your vendor catalogue. It will be available for customer menus when the existing menu workflow includes it.'}
      submitLabel={editingItem ? undefined : 'Add item'}
      onClose={() => { setEditingItem(null); setShowNewItem(false); }}
      onSubmit={saveItem}
    />}
    {(editingCategory || showNewCategory) && <CategoryModal
      category={editingCategory}
      submitting={busy}
      usePrimaryButtons
      onClose={() => { setEditingCategory(null); setShowNewCategory(false); }}
      onSubmit={saveCategory}
    />}
    {configuringItem && <VendorMenuItemConfigurationModal
      item={configuringItem}
      token={token}
      onClose={() => setConfiguringItem(null)}
      onSaved={() => setNotice(`${configuringItem.name} details saved.`)}
    />}
    {editingOptionGroup && <VendorOptionGroupEditor
      vendorId={vendorId}
      token={token}
      group={editingOptionGroup.isNew ? null : editingOptionGroup}
      onClose={() => setEditingOptionGroup(null)}
      onSaved={async () => {
        invalidateMenuPages();
        await loadOptionGroups(optionsPage);
        await refreshSummary();
        setNotice(editingOptionGroup.isNew ? 'Option group created.' : 'Option group updated.');
      }}
    />}
  </div>;
}
