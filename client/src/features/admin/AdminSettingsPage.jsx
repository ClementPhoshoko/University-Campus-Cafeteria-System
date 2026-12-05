import { useCallback, useEffect, useMemo, useState } from 'react';
import { IconAdjustments, IconAlertCircle, IconBan, IconBell, IconBolt, IconBuilding, IconCheck, IconChevronDown, IconClock, IconHistory, IconPlus, IconRefresh, IconSettings, IconShieldCheck, IconTools, IconX } from '@tabler/icons-react';
import { useAuth } from '../../hooks/useAuth.js';
import { createAdminServiceFeeRule, listAdminServiceFeeRules, listAuditLogs, updateAdminServiceFeeRule } from '../../services/adminApi.js';

const SECTIONS = [
  { id: 'fees', label: 'Fees & tax', icon: IconAdjustments, active: true },
  { id: 'general', label: 'General', icon: IconSettings },
  { id: 'cancellations', label: 'Cancellations', icon: IconBan },
  { id: 'features', label: 'Features', icon: IconBolt },
  { id: 'notifications', label: 'Notifications', icon: IconBell },
  { id: 'maintenance', label: 'Maintenance', icon: IconTools },
];
const money = (value) => new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' }).format(Number(value || 0));
const toJohannesburgInput = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
};
const displayDate = (value) => value ? new Intl.DateTimeFormat('en-ZA', { timeZone: 'Africa/Johannesburg', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'No end date';
const toJohannesburgIso = (value) => `${value}:00+02:00`;
const emptyForm = () => ({ name: '', scope: 'platform', site_id: '', vendor_location_id: '', calculation_type: 'percentage', amount: '', active_from: toJohannesburgInput(new Date().toISOString()), active_until: '', priority: 0, is_active: true, reason: '' });

function SelectField({ label, value, onChange, children, hint, required = false }) {
  return <label className="config-field"><span className="config-field__label">{label}{required && <i aria-hidden="true"> *</i>}</span><span className="config-select-wrap"><select className="config-control" value={value} onChange={onChange} required={required}>{children}</select><IconChevronDown size={15} aria-hidden="true" /></span>{hint && <small className="config-field__hint">{hint}</small>}</label>;
}

function FeeRuleModal({ rule, sites, locations, onClose, onSaved }) {
  const { session } = useAuth();
  const [form, setForm] = useState(() => rule ? ({ ...emptyForm(), ...rule, active_from: toJohannesburgInput(rule.active_from), active_until: toJohannesburgInput(rule.active_until), amount: String(rule.amount), reason: '' }) : emptyForm());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const amountValue = Number(form.amount);
  const sampleFee = Number.isFinite(amountValue) ? (form.calculation_type === 'percentage' ? amountValue : amountValue) : 0;
  const filteredLocations = locations.filter((location) => !form.site_id || location.site_id === form.site_id);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!confirmed) { setError('Confirm the impact preview before saving this fee change.'); return; }
    setSaving(true);
    const payload = {
      ...form,
      amount: Number(form.amount),
      priority: Number(form.priority),
      active_from: toJohannesburgIso(form.active_from),
      active_until: form.active_until ? toJohannesburgIso(form.active_until) : null,
      expected_updated_at: rule?.updated_at,
    };
    try {
      const result = rule
        ? await updateAdminServiceFeeRule(session?.access_token, rule.id, payload)
        : await createAdminServiceFeeRule(session?.access_token, payload);
      onSaved(result.rule);
    } catch (saveError) {
      setError(saveError.message || 'Could not save the fee rule.');
    } finally {
      setSaving(false);
    }
  };

  return <div className="config-modal" role="presentation"><button className="config-modal__scrim" onClick={onClose} aria-label="Close fee rule dialog" /><section className="config-modal__panel" role="dialog" aria-modal="true" aria-labelledby="config-modal-title">
    <header className="config-modal__header"><div><span className="config-eyebrow">Service fee configuration</span><h2 id="config-modal-title">{rule ? 'Edit fee rule' : 'Create fee rule'}</h2><p>Changes affect new quotes and orders calculated after the effective start time.</p></div><button type="button" className="config-icon-button" onClick={onClose} aria-label="Close dialog"><IconX size={18} /></button></header>
    <form onSubmit={submit} className="config-form">
      <div className="config-form__grid">
        <label className="config-field config-field--wide"><span className="config-field__label">Rule name <i>*</i></span><input className="config-control" value={form.name} onChange={(event) => set('name', event.target.value)} minLength={3} maxLength={100} placeholder="e.g. Main campus service fee" required /><small className="config-field__hint">Use a clear name administrators can recognize.</small></label>
        <SelectField label="Applies to" value={form.scope} onChange={(event) => { set('scope', event.target.value); set('site_id', ''); set('vendor_location_id', ''); }} required>
          <option value="platform">All campuses</option><option value="site">One campus</option><option value="vendor_location">One vendor location</option>
        </SelectField>
        {form.scope === 'site' && <SelectField label="Campus" value={form.site_id} onChange={(event) => set('site_id', event.target.value)} required><option value="">Select a campus</option>{sites.map((site) => <option key={site.id} value={site.id}>{site.name}{site.code ? ` · ${site.code}` : ''}</option>)}</SelectField>}
        {form.scope === 'vendor_location' && <SelectField label="Vendor location" value={form.vendor_location_id} onChange={(event) => set('vendor_location_id', event.target.value)} required><option value="">Select a vendor location</option>{filteredLocations.map((location) => <option key={location.id} value={location.id}>{location.vendor_name} · {location.name}</option>)}</SelectField>}
        <SelectField label="Calculation" value={form.calculation_type} onChange={(event) => set('calculation_type', event.target.value)} required><option value="percentage">Percentage of subtotal</option><option value="fixed">Fixed amount</option></SelectField>
        <label className="config-field"><span className="config-field__label">{form.calculation_type === 'percentage' ? 'Rate' : 'Fee amount'} <i>*</i></span><span className="config-input-suffix"><input className="config-control" type="number" value={form.amount} onChange={(event) => set('amount', event.target.value)} min="0" max={form.calculation_type === 'percentage' ? '100' : '100000'} step={form.calculation_type === 'percentage' ? '0.01' : '0.01'} placeholder={form.calculation_type === 'percentage' ? '5.00' : '25.00'} required /><span>{form.calculation_type === 'percentage' ? '%' : 'ZAR'}</span></span><small className="config-field__hint">{form.calculation_type === 'percentage' ? 'Enter a rate from 0% to 100%.' : 'Enter a fixed amount from R0 to R100,000.'}</small></label>
        <label className="config-field"><span className="config-field__label">Priority</span><input className="config-control" type="number" value={form.priority} onChange={(event) => set('priority', event.target.value)} min="-1000" max="1000" step="1" placeholder="0" /><small className="config-field__hint">Within the same scope, a larger number wins. Specific scopes override broader scopes.</small></label>
        <label className="config-field"><span className="config-field__label">Effective from <i>*</i></span><input className="config-control" type="datetime-local" value={form.active_from} onChange={(event) => set('active_from', event.target.value)} required /><small className="config-field__hint">Local time: Africa/Johannesburg.</small></label>
        <label className="config-field"><span className="config-field__label">Effective until</span><input className="config-control" type="datetime-local" value={form.active_until} onChange={(event) => set('active_until', event.target.value)} min={form.active_from} /><small className="config-field__hint">Leave blank for no scheduled end.</small></label>
        <SelectField label="Rule status" value={String(form.is_active)} onChange={(event) => set('is_active', event.target.value === 'true')} required><option value="true">Active</option><option value="false">Inactive</option></SelectField>
        <label className="config-field config-field--wide"><span className="config-field__label">Reason for change <i>*</i></span><textarea className="config-control config-control--textarea" value={form.reason} onChange={(event) => set('reason', event.target.value)} minLength={8} maxLength={500} rows={3} placeholder="Explain why this fee rule is being created or changed…" required /><small className="config-field__hint">Saved with the administrator and before/after values in the audit log.</small></label>
      </div>
      <div className="config-impact"><span className="config-impact__icon"><IconBolt size={17} /></span><div><strong>Example impact on a R100.00 subtotal</strong><p>This rule would apply a service fee of <b>{money(sampleFee)}</b>. New rules only affect calculations within this rule’s scope and effective period.</p></div></div>
      <label className="config-confirm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span>I reviewed the fee impact and effective dates.</span></label>
      {error && <div className="config-error" role="alert"><IconAlertCircle size={16} />{error}</div>}
      <footer className="config-modal__footer"><button type="button" className="admin-action" onClick={onClose} disabled={saving}>Cancel</button><button type="submit" className="admin-action admin-action--approve" disabled={saving || !confirmed}>{saving ? 'Saving…' : rule ? 'Save fee rule' : 'Create fee rule'}</button></footer>
    </form>
  </section></div>;
}

export default function AdminSettingsPage() {
  const { session } = useAuth();
  const [data, setData] = useState({ rules: [], sites: [], vendorLocations: [] });
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('all');
  const [status, setStatus] = useState('all');
  const [editing, setEditing] = useState(undefined);
  const [saveNotice, setSaveNotice] = useState('');

  const load = useCallback(async () => {
    if (!session?.access_token) return;
    setLoading(true); setLoadError('');
    try {
      const [configuration, audit] = await Promise.all([
        listAdminServiceFeeRules(session.access_token),
        listAuditLogs(session.access_token, { page: 1, limit: 6, table_name: 'public.fee_rules' }),
      ]);
      setData({ rules: configuration.rules || [], sites: configuration.sites || [], vendorLocations: configuration.vendorLocations || [] });
      setLogs(audit.logs || []);
    } catch (error) {
      setLoadError(error.message || 'Could not load configuration.');
    } finally { setLoading(false); }
  }, [session?.access_token]);
  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => data.rules.filter((rule) => {
    const target = rule.scope === 'platform' ? 'all campuses' : rule.scope === 'site' ? data.sites.find((item) => item.id === rule.site_id)?.name : data.vendorLocations.find((item) => item.id === rule.vendor_location_id)?.name;
    const matchesSearch = `${rule.name} ${target || ''}`.toLowerCase().includes(query.toLowerCase());
    return matchesSearch && (scope === 'all' || rule.scope === scope) && (status === 'all' || String(rule.is_active) === status);
  }), [data, query, scope, status]);
  const activeCount = data.rules.filter((rule) => rule.is_active).length;
  const currentRule = (rule) => setEditing(rule || null);

  return <main className="admin-config-page">
    <header className="admin-config-heading"><div><span className="admin-config-heading__eyebrow">Admin workspace · Configuration</span><h1>Platform settings</h1><p>Manage settings that are connected to live platform behavior. Each change is validated and audit logged.</p></div><div className={`admin-config-heading__status${loadError ? ' has-error' : ''}`}><span className="admin-config-live-dot" />{loading ? 'Checking connection' : loadError ? 'Setup required' : 'Service fees connected'}</div></header>
    <div className="admin-config-nav" aria-label="Configuration areas">{SECTIONS.map(({ id, label, icon: Icon, active }) => <button key={id} type="button" disabled={!active} className={`admin-config-nav__item${active ? ' is-active' : ' is-deferred'}`}><Icon size={17} />{label}{active ? <span className="admin-config-nav__badge">Live</span> : <span className="admin-config-nav__badge">Later</span>}</button>)}</div>
    <section className="admin-config-note"><IconShieldCheck size={18} /><div><strong>Only connected settings are editable</strong><p>Service-fee rules below are used by cart, order and corporate calculations. If no active rule matches a checkout, the current 5% service-fee fallback is used. Other configuration areas remain unavailable until their runtime behavior is connected.</p></div></section>
    {saveNotice && <div className="admin-config-success" role="status"><IconCheck size={16} />{saveNotice}<button type="button" onClick={() => setSaveNotice('')} aria-label="Dismiss message"><IconX size={15} /></button></div>}
    <section className="admin-config-metrics" aria-label="Service fee summary"><article><span>Service fee rules</span><strong>{loading ? '—' : data.rules.length}</strong><small>Across all scopes</small></article><article><span>Active rules</span><strong>{loading ? '—' : activeCount}</strong><small>Eligible by date and scope</small></article><article><span>Fee calculation</span><strong>ZAR</strong><small>Percentage or fixed amount</small></article></section>
    <div className="admin-config-content">
      <section className="admin-card admin-config-rules"><header className="admin-config-section-head"><div><span className="admin-card__eyebrow">Live configuration</span><h2>Service fee rules</h2><p>More specific scopes take precedence. Within the same scope, higher priority wins; newest start date breaks ties.</p></div><button className="admin-action admin-action--approve" type="button" onClick={() => currentRule()}><IconPlus size={15} /> New rule</button></header>
        <div className="admin-config-filters"><label className="admin-config-search"><IconAdjustments size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by rule or campus…" aria-label="Search fee rules" /></label><SelectField label="Scope" value={scope} onChange={(event) => setScope(event.target.value)}><option value="all">All scopes</option><option value="platform">Platform</option><option value="site">Campus</option><option value="vendor_location">Vendor location</option></SelectField><SelectField label="Status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">All statuses</option><option value="true">Active</option><option value="false">Inactive</option></SelectField><button type="button" className="admin-action admin-config-refresh" onClick={load} disabled={loading}><IconRefresh size={15} /> Refresh</button></div>
        {loadError && <div className="config-error admin-config-load-error" role="alert"><IconAlertCircle size={16} />{loadError}<button type="button" className="admin-action" onClick={load}>Try again</button></div>}
        {loading ? <div className="admin-config-state" aria-live="polite"><span className="admin-config-spinner" />Loading configuration…</div> : !loadError && filtered.length === 0 ? <div className="admin-config-state"><span className="admin-config-empty-icon"><IconAdjustments size={20} /></span><strong>{data.rules.length ? 'No matching rules' : 'No service-fee rules yet'}</strong><span>{data.rules.length ? 'Adjust your filters or search term.' : 'Create the first rule to configure the live service fee.'}</span>{!data.rules.length && <button type="button" className="admin-action admin-action--approve" onClick={() => currentRule()}><IconPlus size={15} /> Create service-fee rule</button>}</div> : !loadError && <div className="admin-config-table-wrap"><table className="admin-table admin-config-table"><thead><tr><th>Rule</th><th>Scope</th><th>Calculation</th><th>Priority</th><th>Effective period</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{filtered.map((rule) => {
          const target = rule.scope === 'platform' ? 'All campuses' : rule.scope === 'site' ? data.sites.find((item) => item.id === rule.site_id)?.name || 'Campus' : data.vendorLocations.find((item) => item.id === rule.vendor_location_id);
          const targetLabel = typeof target === 'string' ? target : `${target?.vendor_name || 'Vendor'} · ${target?.name || 'Location'}`;
          const dateActive = new Date(rule.active_from) <= new Date() && (!rule.active_until || new Date(rule.active_until) > new Date());
          return <tr key={rule.id}><td><strong className="admin-config-rule-name">{rule.name}</strong><small className="admin-config-rule-sub">Updated {displayDate(rule.updated_at)}</small></td><td><span className="admin-config-scope">{rule.scope === 'platform' ? <IconBuilding size={14} /> : <IconAdjustments size={14} />}{targetLabel}</span></td><td><strong>{rule.calculation_type === 'percentage' ? `${Number(rule.amount)}%` : money(rule.amount)}</strong><small className="admin-config-rule-sub">{rule.calculation_type === 'percentage' ? 'of subtotal' : 'fixed service fee'}</small></td><td>{rule.priority}</td><td><span>{displayDate(rule.active_from)}</span><small className="admin-config-rule-sub">Until {displayDate(rule.active_until)}</small></td><td><span className={`admin-config-status ${rule.is_active && dateActive ? 'is-active' : 'is-inactive'}`}><i />{!rule.is_active ? 'Inactive' : dateActive ? 'Active' : 'Scheduled / ended'}</span></td><td><button type="button" className="admin-link-cta" onClick={() => currentRule(rule)}>Edit</button></td></tr>;
        })}</tbody></table></div>}
      </section>
      <aside className="admin-card admin-config-audit"><header className="admin-config-audit__head"><span className="admin-config-audit__icon"><IconHistory size={17} /></span><div><span className="admin-card__eyebrow">Change history</span><h2>Recent fee updates</h2></div></header>{logs.length ? <ul>{logs.map((entry) => <li key={entry.id}><span className="admin-config-audit__dot" /><div><strong>{entry.actor_name || 'Administrator'} {entry.action === 'INSERT' ? 'created a rule' : 'updated a rule'}</strong><p>{entry.reason || 'Configuration change'}</p><time>{displayDate(entry.created_at)}</time></div></li>)}</ul> : <div className="admin-config-audit__empty">{loading ? 'Loading history…' : 'Fee rule changes will appear here after they are saved.'}</div>}<p className="admin-config-audit__foot"><IconCheck size={14} /> Each saved change records the administrator, reason and before/after values.</p></aside>
    </div>
    <div className="admin-config-deferred"><div><span className="admin-card__eyebrow">Coming in a later phase</span><h2>More configuration areas</h2><p>These sections will be enabled after their settings are connected to real platform behavior.</p></div><div className="admin-config-deferred__items">{SECTIONS.filter((section) => !section.active).map(({ id, label, icon: Icon }) => <span key={id}><Icon size={15} />{label}<small>Not connected</small></span>)}</div></div>
    {editing !== undefined && <FeeRuleModal key={editing?.id || 'new'} rule={editing} sites={data.sites} locations={data.vendorLocations} onClose={() => setEditing(undefined)} onSaved={async () => { setEditing(undefined); setSaveNotice('Service-fee rule saved and audit logged.'); await load(); }} />}
  </main>;
}
