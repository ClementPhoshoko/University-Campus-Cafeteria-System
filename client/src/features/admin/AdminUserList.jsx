import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { IconCheck, IconChevronDown, IconChevronRight, IconClock, IconPlus, IconSearch, IconUserCircle, IconUsers } from '@tabler/icons-react';
import Pagination from '../../components/ui/Pagination.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import { listUsers } from '../../services/adminApi.js';
import { useAuth } from '../../hooks/useAuth.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { ALL_ROLES, ROLE_FILTERS, USER_STATUS_FILTERS } from './adminMockData.js';
import emptyStateAvatar from '../../assets/avatars/Disappointed_Student_with_Error_Icon.webp';
import AdminPlatformInvitationsPanel from './AdminPlatformInvitationsPanel.jsx';

const ITEMS_PER_PAGE = 10;
const roleMeta = ALL_ROLES.reduce((map, role) => ({ ...map, [role.id]: role }), {});

function Avatar({ name = '' }) { return <span className="admin-user-avatar" style={{ width: 36, height: 36, fontSize: 13 }}>{name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</span>; }
function StatusPill({ active }) { return <span className={`admin-status admin-status--${active ? 'success' : 'info'}`}>{active ? 'Active' : 'Inactive'}</span>; }
function RoleBadge({ role, vendorRoles = [] }) { const meta = roleMeta[role]; return <span className={`admin-user-role admin-user-role--${meta?.tone || 'info'}`} title={vendorRoles.includes(role) ? 'From active vendor membership' : undefined}>{meta?.label || role}</span>; }
function UserRow({ user }) { return <tr className="admin-order-row"><td><div className="admin-user-cell"><Avatar name={user.full_name || user.email} /><div className="admin-user-cell__body"><Link to={`/admin/users/${user.id}`} className="admin-user-cell__name">{user.full_name || 'Unnamed user'}</Link><span className="admin-user-cell__email">{user.email}</span></div></div></td><td><div className="admin-user-loc"><span>{user.department || '—'}</span><span className="admin-user-loc__meta">{new Date(user.created_at).toLocaleDateString('en-ZA')}</span></div></td><td><div className="admin-user-roles">{user.roles?.length ? user.roles.map((role) => <RoleBadge key={role} role={role} vendorRoles={user.vendorRoles || []} />).reduce((acc, el, i) => [acc, <span key={`sep-${i}`} className="admin-user-roles__sep">,</span>, el]) : <span className="admin-user-roles__none">No roles</span>}</div></td><td><StatusPill active={user.is_active} /></td><td className="admin-order-cta"><Link to={`/admin/users/${user.id}`} className="admin-link-cta">Manage <IconChevronRight size={13} /></Link></td></tr>; }
function StatBlock({ label, value, icon: Icon, loading }) {
  return (
    <div className="admin-users-kpi">
      {loading
        ? <Skeleton className="admin-users-kpi__skeleton-icon" />
        : <span className="admin-users-kpi__icon"><Icon size={24} /></span>}
      <div className="admin-users-kpi__body">
        <span className="admin-users-kpi__label">{label}</span>
        <span className="admin-users-kpi__value">
          {loading ? <Skeleton className="admin-users-kpi__skeleton-value" /> : value}
        </span>
      </div>
    </div>
  );
}

function UsersListSkeleton() {
  return (
    <div
      className="admin-users-skeleton"
      role="status"
      aria-busy="true"
      aria-label="Loading users and roles"
    >
      <span className="sr-only">Loading users and roles</span>
      <div className="admin-card admin-card--full" aria-hidden="true">
        <table className="admin-table admin-users-table admin-users-table--skeleton">
          <thead>
            <tr>
              <th>User</th>
              <th>Department / joined</th>
              <th>Roles</th>
              <th>Status</th>
              <th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 3 }, (_, index) => (
              <tr className="admin-order-row" key={index}>
                <td>
                  <div className="admin-users-skeleton__user">
                    <Skeleton className="admin-users-skeleton__avatar" />
                    <div className="admin-users-skeleton__identity">
                      <Skeleton className="admin-users-skeleton__name" />
                      <Skeleton className="admin-users-skeleton__email" />
                    </div>
                  </div>
                </td>
                <td>
                  <div className="admin-users-skeleton__meta">
                    <Skeleton className="admin-users-skeleton__department" />
                    <Skeleton className="admin-users-skeleton__date" />
                  </div>
                </td>
                <td><Skeleton className="admin-users-skeleton__roles" /></td>
                <td><Skeleton className="admin-users-skeleton__status" /></td>
                <td className="admin-order-cta"><Skeleton className="admin-users-skeleton__action" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function AdminUserList() {
  const { session, initialized } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: ITEMS_PER_PAGE, total: 0, totalPages: 0 });
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 300);
  const [statusFilter, setStatusFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [roleDropdownOpen, setRoleDropdownOpen] = useState(false);
  const [page, setPageState] = useState(() => parseInt(searchParams.get('page')) || 1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [invitesCardOpen, setInvitesCardOpen] = useState(false);
  const roleDropdownRef = useRef(null);
  const token = session?.access_token;

  useEffect(() => {
    const urlPage = parseInt(searchParams.get('page')) || 1;
    if (urlPage !== page) setPageState(urlPage);
  }, [searchParams]);

  const setPage = (value) => {
    setPageState(value);
    setSearchParams((prev) => {
      if (value === 1 || value === undefined) prev.delete('page');
      else prev.set('page', String(value));
      return prev;
    });
  };

  useEffect(() => { const close = (event) => { if (roleDropdownRef.current && !roleDropdownRef.current.contains(event.target)) setRoleDropdownOpen(false); }; document.addEventListener('mousedown', close); return () => document.removeEventListener('mousedown', close); }, []);
  useEffect(() => { setPage(1); }, [debouncedQuery, statusFilter, roleFilter]);
  useEffect(() => {
    if (!initialized || !token) return;
    let cancelled = false;
    setLoading(true); setError('');
    listUsers(token, { page, limit: ITEMS_PER_PAGE, search: debouncedQuery, role: roleFilter === 'all' ? undefined : roleFilter })
      .then((response) => { if (!cancelled) { setUsers(response.users || []); setPagination(response.pagination || {}); } })
      .catch((err) => { if (!cancelled) setError(err.message || 'Could not load users.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [initialized, page, debouncedQuery, roleFilter, token]);

  const visibleUsers = useMemo(() => users.filter((user) => statusFilter === 'all' || (statusFilter === 'active' && user.is_active) || (statusFilter !== 'active' && !user.is_active)), [statusFilter, users]);
  const activeCount = users.filter((user) => user.is_active).length;
  const adminCount = users.filter((user) => user.roles?.includes('admin')).length;

  return <div className="admin-orders"><header className="admin-users-header"><div className="admin-users-header__info"><span className="admin-users-header__eyebrow">Identity & access</span><p className="admin-users-header__sub">Search employees, vendors and admins. Manage roles and access across the platform.</p></div><div className="admin-users-header__actions"><button type="button" className="admin-action admin-action--approve admin-users-header__invite" aria-expanded={invitesCardOpen} aria-controls="admin-platform-invites-card" onClick={() => setInvitesCardOpen((open) => !open)}><IconPlus size={15} /> Support &amp; Auditors Invites</button></div></header><div id="admin-platform-invites-card" className={`admin-platform-invites-disclosure${invitesCardOpen ? ' is-open' : ''}`} aria-hidden={!invitesCardOpen} inert={!invitesCardOpen}><AdminPlatformInvitationsPanel /></div><section className="admin-users-kpis"><StatBlock label="Users on page" value={users.length} icon={IconUsers} loading={loading} /><StatBlock label="Active on page" value={activeCount} icon={IconCheck} loading={loading} /><StatBlock label="Inactive on page" value={users.length - activeCount} icon={IconClock} loading={loading} /><StatBlock label="Admins on page" value={adminCount} icon={IconUserCircle} loading={loading} /></section><div className="admin-orders__filters"><div className="admin-vendors__search admin-orders__search"><IconSearch size={16} /><input type="search" placeholder="Search users by name, email or employee number..." value={query} onChange={(e) => setQuery(e.target.value)} /></div><div className="admin-vendors__chips">{USER_STATUS_FILTERS.map((filter) => <button key={filter.id} type="button" className={`admin-vendors__chip${statusFilter === filter.id ? ' admin-vendors__chip--active' : ''}`} onClick={() => setStatusFilter(filter.id)}>{filter.label}</button>)}</div><div className="admin-orders__vendor-select-wrapper" ref={roleDropdownRef}><button type="button" className="admin-orders__vendor-select" onClick={() => setRoleDropdownOpen((open) => !open)}> {ROLE_FILTERS.find((role) => role.id === roleFilter)?.label || 'All roles'} <IconChevronDown size={14} /></button>{roleDropdownOpen && <div className="admin-orders__vendor-select-dropdown">{ROLE_FILTERS.map((role) => <button key={role.id} type="button" className="admin-orders__vendor-select-option" onClick={() => { setRoleFilter(role.id); setRoleDropdownOpen(false); }}>{role.label}</button>)}</div>}</div></div>{loading ? <UsersListSkeleton /> : error ? <div className="admin-empty"><h3>Could not load users</h3><p>{error}</p></div> : visibleUsers.length ? <><div className="admin-card admin-card--full"><table className="admin-table admin-users-table"><thead><tr><th>User</th><th>Department / joined</th><th>Roles</th><th>Status</th><th /></tr></thead><tbody>{visibleUsers.map((user) => <UserRow key={user.id} user={user} />)}</tbody></table></div><Pagination currentPage={page} totalPages={pagination.totalPages || 1} totalItems={pagination.total || visibleUsers.length} itemsPerPage={ITEMS_PER_PAGE} label="users" onPageChange={setPage} /></> : <div className="admin-empty"><img src={emptyStateAvatar} alt="" className="admin-empty__avatar" /><h3>No users match those filters</h3><p>Try clearing the search or changing the role filter.</p></div>}</div>;
}
