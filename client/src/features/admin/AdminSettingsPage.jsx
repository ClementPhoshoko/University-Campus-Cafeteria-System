import { Children, isValidElement, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { IconAdjustments, IconAlertCircle, IconBan, IconBell, IconBolt, IconBuilding, IconCheck, IconClock, IconHistory, IconPercentage, IconPlus, IconRefresh, IconShieldCheck, IconX } from '@tabler/icons-react';
import { useAuth } from '../../hooks/useAuth.js';
import AdminDropdown from '../../components/ui/AdminDropdown.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import { createAdminCancellationRule, createAdminServiceFeeRule, createAdminTaxRate, listAdminCancellationRules, listAdminNotificationTemplates, listAdminServiceFeeRules, listAdminTaxRates, listAuditLogs, updateAdminCancellationRule, updateAdminNotificationTemplate, updateAdminServiceFeeRule, updateAdminTaxRate } from '../../services/adminApi.js';

const SECTIONS = [
  { id: 'fees', label: 'Fees', icon: IconAdjustments },
  { id: 'tax', label: 'Tax', icon: IconPercentage },
  { id: 'cancellations', label: 'Cancellations', icon: IconBan },
  { id: 'notifications', label: 'Notifications', icon: IconBell },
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
const emptyForm = () => ({ name: '', scope: 'platform', site_id: '', vendor_id: '', vendor_location_id: '', calculation_type: 'percentage', amount: '', active_from: toJohannesburgInput(new Date().toISOString()), active_until: '', priority: 0, is_active: true, reason: '' });

function SelectField({ label, value, onChange, children, hint, required = false, disabled = false }) {
  const id = useId();
  const parsedOptions = Children.toArray(children)
    .filter((child) => isValidElement(child))
    .map((child) => ({
      value: String(child.props.value),
      label: Children.toArray(child.props.children)
        .map((part) => typeof part === 'string' || typeof part === 'number' ? String(part) : '')
        .join(''),
    }));
  const placeholder = parsedOptions.find((option) => option.value === '')?.label || 'Select...';
  const options = parsedOptions.filter((option) => option.value !== '');

  return <div className="config-field"><AdminDropdown id={id} label={label} value={value} options={options} onChange={onChange} placeholder={placeholder} required={required} disabled={disabled} />{hint && <small className="config-field__hint">{hint}</small>}</div>;
}

function ConfigTableSkeleton({ columns, className = '' }) {
  return <div className="admin-config-table-wrap admin-config-skeleton-table" role="status" aria-busy="true">
    <span className="sr-only">Loading configuration items</span>
    <table aria-hidden="true" className={`admin-table admin-config-table ${className}`}><thead><tr>{columns.map((column, index) => <th key={`${column}-${index}`}>{index === columns.length - 1 ? <span className="sr-only">{column}</span> : column}</th>)}</tr></thead><tbody>{Array.from({ length: 3 }, (_, row) => <tr key={row}>{columns.map((column, index) => <td key={`${column}-${index}`}><Skeleton className={`admin-config-skeleton-line${index === 0 ? ' is-primary' : ''}`} /><Skeleton className="admin-config-skeleton-line is-secondary" /></td>)}</tr>)}</tbody></table>
  </div>;
}

function ConfigAuditSkeleton() {
  return <div className="admin-config-audit__loading" role="status" aria-busy="true">
    <span className="sr-only">Loading change history</span>
    <ul aria-hidden="true">{Array.from({ length: 3 }, (_, index) => <li key={index}><Skeleton className="admin-config-audit__skeleton-dot" /><div className="admin-config-audit__skeleton-copy"><Skeleton className="admin-config-audit__skeleton-line is-primary" /><Skeleton className="admin-config-audit__skeleton-line is-secondary" /><Skeleton className="admin-config-audit__skeleton-line is-tertiary" /></div></li>)}</ul>
  </div>;
}

function FeeRulesEmptyState({ hasRules, onCreate }) {
  return <div className="admin-config-state"><span className="admin-config-empty-icon"><IconAdjustments size={20} /></span><strong>{hasRules ? 'No matching rules' : 'No service-fee rules yet'}</strong><span>{hasRules ? 'Adjust your filters or search term.' : 'Create the first rule to configure the live service fee.'}</span>{!hasRules && <button type="button" className="admin-action admin-action--approve" onClick={onCreate}><IconPlus size={15} /> Create service-fee rule</button>}</div>;
}

function FeeRuleModal({ rule, sites, vendors, locations, onClose, onSaved }) {
  const { session } = useAuth();
  const [form, setForm] = useState(() => rule ? ({ ...emptyForm(), ...rule, active_from: toJohannesburgInput(rule.active_from), active_until: toJohannesburgInput(rule.active_until), amount: String(rule.amount), reason: '' }) : emptyForm());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const amountValue = Number(form.amount);
  const sampleFee = Number.isFinite(amountValue) ? (form.calculation_type === 'percentage' ? amountValue : amountValue) : 0;

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!confirmed) { setError('Confirm the impact preview before saving this fee change.'); return; }
    if (form.scope === 'vendor' && !form.vendor_id) { setError('Choose a vendor for this fee rule.'); return; }
    setSaving(true);
    const payload = {
      ...form,
      site_id: form.scope === 'site' ? form.site_id : null,
      vendor_id: form.scope === 'vendor' ? form.vendor_id : null,
      vendor_location_id: form.scope === 'vendor_location' ? form.vendor_location_id : null,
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
        <label className="config-field config-field--wide"><span className="config-field__label">Rule name <i>*</i></span><input className="config-control" value={form.name} onChange={(event) => set('name', event.target.value)} minLength={3} maxLength={100} placeholder="e.g. Restaurant service fee" required /><small className="config-field__hint">Use a clear name administrators can recognize.</small></label>
        <SelectField label="Applies to" value={form.scope} onChange={(value) => { set('scope', value); set('site_id', ''); set('vendor_id', ''); set('vendor_location_id', ''); }} required disabled={Boolean(rule && ['site', 'vendor_location'].includes(rule.scope))}>
          <option value="platform">All vendors (platform default)</option><option value="vendor">One vendor · all locations</option>
          {rule?.scope === 'site' && <option value="site">Legacy campus fallback</option>}
          {rule?.scope === 'vendor_location' && <option value="vendor_location">Legacy vendor-location override</option>}
        </SelectField>
        {form.scope === 'vendor' && <SelectField label="Vendor (all locations)" value={form.vendor_id} onChange={(value) => set('vendor_id', value)} required><option value="">Select a vendor</option>{vendors.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}</SelectField>}
        {form.scope === 'site' && <div className="config-field"><span className="config-field__label">Existing campus fallback</span><strong>{sites.find((site) => site.id === form.site_id)?.name || 'Unavailable campus'}</strong><small className="config-field__hint">Kept as fallback for existing configuration. New rules must target a vendor.</small></div>}
        {form.scope === 'vendor_location' && <div className="config-field"><span className="config-field__label">Existing location override</span><strong>{locations.find((location) => location.id === form.vendor_location_id)?.vendor_name || 'Vendor'} · {locations.find((location) => location.id === form.vendor_location_id)?.name || 'Unavailable location'}</strong><small className="config-field__hint">Kept for compatibility with existing location-specific rules.</small></div>}
        <SelectField label="Calculation" value={form.calculation_type} onChange={(value) => set('calculation_type', value)} required><option value="percentage">Percentage of subtotal</option><option value="fixed">Fixed amount</option></SelectField>
        <label className="config-field"><span className="config-field__label">{form.calculation_type === 'percentage' ? 'Rate' : 'Fee amount'} <i>*</i></span><span className="config-input-suffix"><input className="config-control" type="number" value={form.amount} onChange={(event) => set('amount', event.target.value)} min="0" max={form.calculation_type === 'percentage' ? '100' : '100000'} step={form.calculation_type === 'percentage' ? '0.01' : '0.01'} placeholder={form.calculation_type === 'percentage' ? '5.00' : '25.00'} required /><span>{form.calculation_type === 'percentage' ? '%' : 'ZAR'}</span></span><small className="config-field__hint">{form.calculation_type === 'percentage' ? 'Enter a rate from 0% to 100%.' : 'Enter a fixed amount from R0 to R100,000.'}</small></label>
        <label className="config-field"><span className="config-field__label">Priority</span><input className="config-control" type="number" value={form.priority} onChange={(event) => set('priority', event.target.value)} min="-1000" max="1000" step="1" placeholder="0" /><small className="config-field__hint">Within the same scope, a larger number wins. Specific scopes override broader scopes.</small></label>
        <label className="config-field"><span className="config-field__label">Effective from <i>*</i></span><input className="config-control" type="datetime-local" value={form.active_from} onChange={(event) => set('active_from', event.target.value)} required /><small className="config-field__hint">Local time: Africa/Johannesburg.</small></label>
        <label className="config-field"><span className="config-field__label">Effective until</span><input className="config-control" type="datetime-local" value={form.active_until} onChange={(event) => set('active_until', event.target.value)} min={form.active_from} /><small className="config-field__hint">Leave blank for no scheduled end.</small></label>
        <SelectField label="Rule status" value={String(form.is_active)} onChange={(value) => set('is_active', value === 'true')} required><option value="true">Active</option><option value="false">Inactive</option></SelectField>
        <label className="config-field config-field--wide"><span className="config-field__label">Reason for change <i>*</i></span><textarea className="config-control config-control--textarea" value={form.reason} onChange={(event) => set('reason', event.target.value)} minLength={8} maxLength={500} rows={3} placeholder="Explain why this fee rule is being created or changed…" required /><small className="config-field__hint">Saved with the administrator and before/after values in the audit log.</small></label>
      </div>
      <div className="config-impact"><span className="config-impact__icon"><IconBolt size={17} /></span><div><strong>Example impact on a R100.00 subtotal</strong><p>This rule would apply a service fee of <b>{money(sampleFee)}</b>. New rules only affect calculations within this rule’s scope and effective period.</p></div></div>
      <label className="config-confirm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span>I reviewed the fee impact and effective dates.</span></label>
      {error && <div className="config-error" role="alert"><IconAlertCircle size={16} />{error}</div>}
      <footer className="config-modal__footer"><button type="button" className="admin-action" onClick={onClose} disabled={saving}>Cancel</button><button type="submit" className="admin-action admin-action--approve" disabled={saving || !confirmed}>{saving ? 'Saving…' : rule ? 'Save fee rule' : 'Create fee rule'}</button></footer>
    </form>
  </section></div>;
}

function TaxRateModal({ rate, sites, vendors, onClose, onSaved }) {
  const { session } = useAuth();
  const [form, setForm] = useState(() => rate ? ({ ...rate, scope: rate.vendor_id ? 'vendor' : rate.site_id ? 'site' : 'platform', rate: String(rate.rate), active_from: toJohannesburgInput(rate.active_from), active_until: toJohannesburgInput(rate.active_until), reason: '' }) : ({ name: '', scope: 'platform', site_id: '', vendor_id: '', rate: '', active_from: toJohannesburgInput(new Date().toISOString()), active_until: '', is_active: true, reason: '' }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const percentage = Number(form.rate) || 0;

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!confirmed) { setError('Confirm the tax preview and effective dates before saving.'); return; }
    if (form.scope === 'vendor' && !form.vendor_id) { setError('Choose a vendor for this tax rate.'); return; }
    setSaving(true);
    try {
      const payload = {
        ...form,
        rate: percentage,
        site_id: form.scope === 'site' ? form.site_id : null,
        vendor_id: form.scope === 'vendor' ? form.vendor_id : null,
        active_from: toJohannesburgIso(form.active_from),
        active_until: form.active_until ? toJohannesburgIso(form.active_until) : null,
        expected_updated_at: rate?.updated_at,
      };
      const result = rate
        ? await updateAdminTaxRate(session?.access_token, rate.id, payload)
        : await createAdminTaxRate(session?.access_token, payload);
      onSaved(result.rate);
    } catch (saveError) {
      setError(saveError.message || 'Could not save the tax rate.');
    } finally { setSaving(false); }
  };

  return <div className="config-modal" role="presentation"><button type="button" className="config-modal__scrim" onClick={onClose} aria-label="Close tax rate dialog" /><section className="config-modal__panel" role="dialog" aria-modal="true" aria-labelledby="tax-modal-title">
    <header className="config-modal__header"><div><span className="config-eyebrow">Tax configuration</span><h2 id="tax-modal-title">{rate ? 'Edit tax rate' : 'Create tax rate'}</h2><p>Applies to menu subtotal before fees. Existing order totals keep their saved tax amount.</p></div><button type="button" className="config-icon-button" onClick={onClose} aria-label="Close dialog"><IconX size={18} /></button></header>
    <form onSubmit={submit} className="config-form"><div className="config-form__grid">
      <label className="config-field config-field--wide"><span className="config-field__label">Rate name <i>*</i></span><input className="config-control" value={form.name} onChange={(event) => set('name', event.target.value)} minLength={3} maxLength={100} placeholder="e.g. Standard VAT" required /></label>
      {rate?.site_id
        ? <div className="config-field"><span className="config-field__label">Existing campus fallback</span><strong>{sites.find((site) => site.id === rate.site_id)?.name || 'Unavailable campus'}</strong><small className="config-field__hint">Kept as fallback for existing configuration. New rates must target a vendor.</small></div>
        : <SelectField label="Applies to" value={form.scope} onChange={(value) => { set('scope', value); set('site_id', ''); set('vendor_id', ''); }} required><option value="platform">All vendors (platform default)</option><option value="vendor">One vendor · all locations</option></SelectField>}
      {form.scope === 'vendor' && <SelectField label="Vendor (all locations)" value={form.vendor_id} onChange={(value) => set('vendor_id', value)} required><option value="">Select a vendor</option>{vendors.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}</SelectField>}
      <label className="config-field"><span className="config-field__label">Tax rate <i>*</i></span><span className="config-input-suffix"><input className="config-control" type="number" min="0" max="100" step="0.001" value={form.rate} onChange={(event) => set('rate', event.target.value)} placeholder="15.000" required /><span>%</span></span><small className="config-field__hint">Enter a percentage from 0% to 100%.</small></label>
      <SelectField label="Rate status" value={String(form.is_active)} onChange={(value) => set('is_active', value === 'true')} required><option value="true">Active</option><option value="false">Inactive</option></SelectField>
      <label className="config-field"><span className="config-field__label">Effective from <i>*</i></span><input className="config-control" type="datetime-local" value={form.active_from} onChange={(event) => set('active_from', event.target.value)} required /><small className="config-field__hint">Local time: Africa/Johannesburg.</small></label>
      <label className="config-field"><span className="config-field__label">Effective until</span><input className="config-control" type="datetime-local" value={form.active_until} onChange={(event) => set('active_until', event.target.value)} min={form.active_from} /><small className="config-field__hint">Leave blank for no scheduled end.</small></label>
      <label className="config-field config-field--wide"><span className="config-field__label">Reason for change <i>*</i></span><textarea className="config-control config-control--textarea" value={form.reason} onChange={(event) => set('reason', event.target.value)} minLength={8} maxLength={500} rows={3} placeholder="Explain why this tax rate is being created or changed…" required /><small className="config-field__hint">Saved with the administrator and before/after values in the audit log.</small></label>
    </div>
    <div className="config-impact"><span className="config-impact__icon"><IconPercentage size={17} /></span><div><strong>Example impact on a R100.00 menu subtotal</strong><p>Tax would be <b>{money(percentage)}</b>; the service fee is excluded from the taxable amount.</p></div></div>
    <label className="config-confirm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span>I reviewed the tax rate and effective dates.</span></label>
    {error && <div className="config-error" role="alert"><IconAlertCircle size={16} />{error}</div>}
    <footer className="config-modal__footer"><button type="button" className="admin-action" onClick={onClose} disabled={saving}>Cancel</button><button type="submit" className="admin-action admin-action--approve" disabled={saving || !confirmed}>{saving ? 'Saving…' : rate ? 'Save tax rate' : 'Create tax rate'}</button></footer></form>
  </section></div>;
}

function renderTemplatePreview(template, context) {
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (_, key) => String(context?.[key] ?? `{${key}}`));
}

function NotificationTemplateModal({ template, onClose, onSaved }) {
  const { session } = useAuth();
  const [form, setForm] = useState({ title_template: template.title_template, body_template: template.body_template, reason: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!confirmed) { setError('Confirm the message preview before saving this notification template.'); return; }
    setSaving(true);
    try {
      const result = await updateAdminNotificationTemplate(session?.access_token, template.event_key, {
        ...form,
        expected_updated_at: template.updated_at,
      });
      onSaved(result.template);
    } catch (saveError) {
      setError(saveError.message || 'Could not save the notification template.');
    } finally { setSaving(false); }
  };
  const context = template.preview_context || {};

  return <div className="config-modal" role="presentation"><button type="button" className="config-modal__scrim" onClick={onClose} aria-label="Close notification template dialog" /><section className="config-modal__panel" role="dialog" aria-modal="true" aria-labelledby="notification-modal-title">
    <header className="config-modal__header"><div><span className="config-eyebrow">Notification template · {template.event_key}</span><h2 id="notification-modal-title">Edit message</h2><p>Used for {template.enabled_channels.map((channel) => channel === 'in_app' ? 'in-app' : channel).join(' and ')} notifications. Event delivery and channel rules stay managed by the platform.</p></div><button type="button" className="config-icon-button" onClick={onClose} aria-label="Close dialog"><IconX size={18} /></button></header>
    <form onSubmit={submit} className="config-form"><div className="config-form__grid">
      <label className="config-field config-field--wide"><span className="config-field__label">Title <i>*</i></span><input className="config-control" value={form.title_template} onChange={(event) => set('title_template', event.target.value)} minLength={2} maxLength={120} placeholder="Short message title" required /><small className="config-field__hint">2–120 characters.</small></label>
      <label className="config-field config-field--wide"><span className="config-field__label">Message <i>*</i></span><textarea className="config-control config-control--textarea" value={form.body_template} onChange={(event) => set('body_template', event.target.value)} minLength={5} maxLength={1000} rows={4} placeholder="Write the notification message" required /><small className="config-field__hint">5–1,000 characters. Available fields: {template.variables.map((key) => `{${key}}`).join(', ') || 'none'}.</small></label>
      <label className="config-field config-field--wide"><span className="config-field__label">Reason for change <i>*</i></span><textarea className="config-control config-control--textarea" value={form.reason} onChange={(event) => set('reason', event.target.value)} minLength={8} maxLength={500} rows={3} placeholder="Explain why this notification message is changing…" required /><small className="config-field__hint">Saved with administrator identity and before/after values.</small></label>
    </div>
    <div className="config-template-preview"><span className="admin-card__eyebrow">Preview</span><strong>{renderTemplatePreview(form.title_template, context)}</strong><p>{renderTemplatePreview(form.body_template, context)}</p></div>
    <label className="config-confirm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span>I reviewed the sample notification and delivery channels.</span></label>
    {error && <div className="config-error" role="alert"><IconAlertCircle size={16} />{error}</div>}
    <footer className="config-modal__footer"><button type="button" className="admin-action" onClick={onClose} disabled={saving}>Cancel</button><button type="submit" className="admin-action admin-action--approve" disabled={saving || !confirmed}>{saving ? 'Saving…' : 'Save message'}</button></footer></form>
  </section></div>;
}

const DEFAULT_CANCELLATION_RULE = { cutoff_minutes_before_collection: 15, allow_cancel_after_payment: true, default_refund_percentage: 100, admin_override_allowed: false };

function CancellationRuleModal({ location, onClose, onSaved }) {
  const { session } = useAuth();
  const initialRule = location.rule || DEFAULT_CANCELLATION_RULE;
  const [form, setForm] = useState({ ...initialRule, reason: '' });
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const isEditing = Boolean(location.rule);
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!confirmed) { setError('Confirm that you reviewed the cancellation and refund behavior.'); return; }
    setSaving(true);
    const payload = {
      cutoff_minutes_before_collection: Number(form.cutoff_minutes_before_collection),
      allow_cancel_after_payment: form.allow_cancel_after_payment,
      default_refund_percentage: Number(form.default_refund_percentage),
      admin_override_allowed: form.admin_override_allowed,
      reason: form.reason,
      expected_updated_at: location.rule?.updated_at,
      vendor_location_id: location.id,
    };
    try {
      const result = isEditing
        ? await updateAdminCancellationRule(session?.access_token, location.id, payload)
        : await createAdminCancellationRule(session?.access_token, payload);
      onSaved(result.rule);
    } catch (saveError) {
      setError(saveError.message || 'Could not save the cancellation rule.');
    } finally { setSaving(false); }
  };
  return <div className="config-modal" role="presentation"><button className="config-modal__scrim" onClick={onClose} aria-label="Close cancellation rule dialog" /><section className="config-modal__panel" role="dialog" aria-modal="true" aria-labelledby="cancellation-modal-title">
    <header className="config-modal__header"><div><span className="config-eyebrow">Cancellation policy · {location.vendor_name}</span><h2 id="cancellation-modal-title">{isEditing ? 'Edit cancellation rule' : 'Configure cancellation rule'}</h2><p>{location.location_name}. These settings apply to new cancellation requests for this location.</p></div><button type="button" className="config-icon-button" onClick={onClose} aria-label="Close dialog"><IconX size={18} /></button></header>
    <form className="config-form" onSubmit={submit}><div className="config-form__grid">
      <label className="config-field"><span className="config-field__label">Cancellation cutoff <i>*</i></span><span className="config-input-suffix"><input className="config-control" type="number" min="0" max="1440" step="1" value={form.cutoff_minutes_before_collection} onChange={(event) => set('cutoff_minutes_before_collection', event.target.value)} placeholder="15" required /><span>minutes</span></span><small className="config-field__hint">Customers can cancel until this many minutes before collection.</small></label>
      <SelectField label="Customer cancellations after payment" value={String(form.allow_cancel_after_payment)} onChange={(value) => set('allow_cancel_after_payment', value === 'true')} hint="Pending refunds require manual processing; the app will not mark payment as refunded automatically."><option value="true">Allowed · create pending refund</option><option value="false">Not allowed</option></SelectField>
      <label className="config-field"><span className="config-field__label">Default refund</span><span className="config-input-suffix"><input className="config-control" type="number" min="0" max="100" step="0.01" value={form.default_refund_percentage} onChange={(event) => set('default_refund_percentage', event.target.value)} placeholder="100" required /><span>%</span></span><small className="config-field__hint">Applied to the paid order total when a pending refund is created.</small></label>
      <SelectField label="Admin override" value={String(form.admin_override_allowed)} onChange={(value) => set('admin_override_allowed', value === 'true')} hint="Overrides never change the configured refund percentage."><option value="false">Disabled · follow this policy</option><option value="true">Allowed · admins can bypass cutoff and payment restriction</option></SelectField>
      <label className="config-field config-field--wide"><span className="config-field__label">Reason for change <i>*</i></span><textarea className="config-control config-control--textarea" value={form.reason} onChange={(event) => set('reason', event.target.value)} minLength={8} maxLength={500} rows={3} placeholder="Explain why this location’s cancellation policy is changing…" required /><small className="config-field__hint">Saved with administrator identity and before/after values in the audit log.</small></label>
    </div>
    <div className="config-impact"><span className="config-impact__icon"><IconClock size={17} /></span><div><strong>Policy preview for a paid R100.00 order</strong><p>A customer cancellation allowed by this rule would create a pending manual refund of <b>{money(100 * Number(form.default_refund_percentage || 0) / 100)}</b>. The payment remains recorded as paid until the refund is processed.</p></div></div>
    <label className="config-confirm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span>I reviewed the cancellation cutoff, permissions and refund outcome.</span></label>
    {error && <div className="config-error" role="alert"><IconAlertCircle size={16} />{error}</div>}
    <footer className="config-modal__footer"><button type="button" className="admin-action" onClick={onClose} disabled={saving}>Cancel</button><button type="submit" className="admin-action admin-action--approve" disabled={saving || !confirmed}>{saving ? 'Saving…' : isEditing ? 'Save cancellation rule' : 'Create cancellation rule'}</button></footer></form>
  </section></div>;
}

export default function AdminSettingsPage() {
  const { session } = useAuth();
  const [tab, setTab] = useState('fees');
  const [data, setData] = useState({ rules: [], taxRates: [], templates: [], sites: [], vendors: [], vendorLocations: [], cancellationLocations: [] });
  const [logsByTab, setLogsByTab] = useState({});
  const [loadingTabs, setLoadingTabs] = useState({ fees: true });
  const [loadErrors, setLoadErrors] = useState({});
  const loadedTabs = useRef(new Set());
  const inFlightTabs = useRef(new Map());
  const [query, setQuery] = useState('');
  const [notificationQuery, setNotificationQuery] = useState('');
  const [scope, setScope] = useState('all');
  const [status, setStatus] = useState('all');
  const [editing, setEditing] = useState(undefined);
  const [editingTaxRate, setEditingTaxRate] = useState(undefined);
  const [editingNotification, setEditingNotification] = useState(undefined);
  const [editingCancellation, setEditingCancellation] = useState(undefined);
  const [saveNotice, setSaveNotice] = useState('');

  const loadTab = useCallback((tabId, force = false) => {
    const token = session?.access_token;
    if (!token) return Promise.resolve();
    if (!force && loadedTabs.current.has(tabId)) return Promise.resolve();
    if (inFlightTabs.current.has(tabId)) return inFlightTabs.current.get(tabId);

    setLoadingTabs((current) => ({ ...current, [tabId]: true }));
    setLoadErrors((current) => ({ ...current, [tabId]: '' }));
    const request = (async () => {
      try {
        let configuration;
        let audit;
        switch (tabId) {
          case 'fees':
            [configuration, audit] = await Promise.all([
              listAdminServiceFeeRules(token),
              listAuditLogs(token, { page: 1, limit: 8, table_name: 'public.fee_rules' }),
            ]);
            setData((current) => ({ ...current, rules: configuration.rules || [], sites: configuration.sites || [], vendors: configuration.vendors || [], vendorLocations: configuration.vendorLocations || [] }));
            break;
          case 'tax': {
            const [taxConfiguration, taxAudit] = await Promise.all([
              listAdminTaxRates(token),
              listAuditLogs(token, { page: 1, limit: 8, table_name: 'public.tax_rates' }),
            ]);
            audit = taxAudit;
            setData((current) => ({ ...current, taxRates: taxConfiguration.rates || [], sites: taxConfiguration.sites || [], vendors: taxConfiguration.vendors || [] }));
            break;
          }
          case 'cancellations': {
            const [cancellationConfig, cancellationAudit] = await Promise.all([
              listAdminCancellationRules(token),
              listAuditLogs(token, { page: 1, limit: 8, table_name: 'public.cancellation_rules' }),
            ]);
            audit = cancellationAudit;
            setData((current) => ({ ...current, cancellationLocations: cancellationConfig.locations || [] }));
            break;
          }
          case 'notifications': {
            const [notificationConfig, notificationAudit] = await Promise.all([
              listAdminNotificationTemplates(token),
              listAuditLogs(token, { page: 1, limit: 8, table_name: 'public.notification_templates' }),
            ]);
            audit = notificationAudit;
            setData((current) => ({ ...current, templates: notificationConfig.templates || [] }));
            break;
          }
          default:
            throw new Error(`Unknown configuration tab: ${tabId}`);
        }
        setLogsByTab((current) => ({ ...current, [tabId]: audit.logs || [] }));
        loadedTabs.current.add(tabId);
      } catch (error) {
        setLoadErrors((current) => ({ ...current, [tabId]: error.message || 'Could not load configuration.' }));
      } finally {
        setLoadingTabs((current) => ({ ...current, [tabId]: false }));
        inFlightTabs.current.delete(tabId);
      }
    })();
    inFlightTabs.current.set(tabId, request);
    return request;
  }, [session?.access_token]);

  useEffect(() => { loadTab(tab); }, [loadTab, tab]);
  const load = useCallback(() => loadTab(tab, true), [loadTab, tab]);

  const filtered = useMemo(() => data.rules.filter((rule) => {
    const target = rule.scope === 'platform' ? 'all vendors' : rule.scope === 'vendor' ? data.vendors.find((item) => item.id === rule.vendor_id)?.name : rule.scope === 'site' ? data.sites.find((item) => item.id === rule.site_id)?.name : data.vendorLocations.find((item) => item.id === rule.vendor_location_id)?.name;
    const matchesSearch = `${rule.name} ${target || ''}`.toLowerCase().includes(query.toLowerCase());
    return matchesSearch && (scope === 'all' || rule.scope === scope) && (status === 'all' || String(rule.is_active) === status);
  }), [data, query, scope, status]);
  const activeCount = data.rules.filter((rule) => rule.is_active).length;
  const loadError = loadErrors[tab] || '';
  const loading = Boolean(loadingTabs[tab]) || (!loadedTabs.current.has(tab) && !loadError);
  const selectedLogs = logsByTab[tab] || [];
  const sectionLabel = tab === 'cancellations' ? 'cancellation' : tab === 'tax' ? 'tax' : tab === 'notifications' ? 'notification' : 'fee';
  const filteredTemplates = data.templates.filter((template) => `${template.event_key} ${template.category} ${template.title_template} ${template.body_template}`.toLowerCase().includes(notificationQuery.toLowerCase()));
  const currentRule = (rule) => setEditing(rule || null);
  const handleTabKeyDown = (event, index) => {
    const direction = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!direction) return;
    event.preventDefault();
    const next = SECTIONS[(index + direction + SECTIONS.length) % SECTIONS.length];
    setTab(next.id);
    loadTab(next.id);
    requestAnimationFrame(() => document.getElementById(`admin-config-tab-${next.id}`)?.focus());
  };

  return <main className="admin-config-page">
    <header className="admin-config-heading"><div><span className="admin-config-heading__eyebrow">Admin workspace · Configuration</span><h1>Platform settings</h1><p>Manage settings that are connected to live platform behavior. Each change is validated and audit logged.</p></div><div className={`admin-config-heading__status${loadError ? ' has-error' : ''}`}><span className="admin-config-live-dot" />{loading ? <><span className="sr-only">Checking connection</span><Skeleton className="admin-config-status-skeleton" /></> : loadError ? 'Setup required' : 'Active configuration connected'}</div></header>
    <nav className="admin-config-tabs" aria-label="Configuration sections"><div role="tablist" aria-label="Configuration categories">{SECTIONS.map(({ id, label, icon: Icon }, index) => <button key={id} id={`admin-config-tab-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls="admin-config-panel" tabIndex={tab === id ? 0 : -1} className={`admin-config-tab${tab === id ? ' is-active' : ''}`} onClick={() => setTab(id)} onKeyDown={(event) => handleTabKeyDown(event, index)}><Icon size={17} /><span>{label}</span></button>)}</div></nav>
    <aside className="admin-config-note"><IconShieldCheck size={16} /><p><strong>Configuration changes are controlled and auditable.</strong> Only connected settings are editable. Each saved change requires a reason and records before-and-after values.</p></aside>
    {saveNotice && <div className="admin-config-success" role="status"><IconCheck size={16} />{saveNotice}<button type="button" onClick={() => setSaveNotice('')} aria-label="Dismiss message"><IconX size={15} /></button></div>}
    <div className="admin-config-content" id="admin-config-panel" role="tabpanel" aria-labelledby={`admin-config-tab-${tab}`}>
      {tab === 'fees' && <>
        <section className="admin-config-metrics" aria-label="Service fee summary"><article><span>Service fee rules</span><strong>{loading ? <Skeleton className="admin-config-metric-skeleton" /> : data.rules.length}</strong><small>Across all scopes</small></article><article><span>Active fee rules</span><strong>{loading ? <Skeleton className="admin-config-metric-skeleton" /> : activeCount}</strong><small>Eligible by date and scope</small></article><article><span>Calculation currency</span><strong>ZAR</strong><small>Percentage or fixed amount</small></article></section>
        <section className="admin-card admin-config-rules"><header className="admin-config-section-head"><div><span className="admin-card__eyebrow">Live configuration</span><h2>Service fee rules</h2><p>Vendor-wide rules apply across all locations for that restaurant. Existing location overrides and campus rules remain more-specific legacy fallbacks. Within a scope, higher priority wins; newest start date breaks ties.</p></div><button className="admin-action admin-action--approve" type="button" onClick={() => currentRule()}><IconPlus size={15} /> New rule</button></header>
        <div className="admin-config-filters"><label className="admin-config-search"><IconAdjustments size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by rule or vendor…" aria-label="Search fee rules" /></label><SelectField label="Scope" value={scope} onChange={setScope}><option value="all">All scopes</option><option value="platform">Platform</option><option value="vendor">Vendor · all locations</option>{data.rules.some((rule) => rule.scope === 'site') && <option value="site">Legacy campus fallback</option>}{data.rules.some((rule) => rule.scope === 'vendor_location') && <option value="vendor_location">Legacy location override</option>}</SelectField><SelectField label="Status" value={status} onChange={setStatus}><option value="all">All statuses</option><option value="true">Active</option><option value="false">Inactive</option></SelectField><button type="button" className="admin-action admin-config-refresh" onClick={load} disabled={loading}><IconRefresh size={15} /> Refresh</button></div>
        {loadError && <div className="config-error admin-config-load-error" role="alert"><IconAlertCircle size={16} />{loadError}<button type="button" className="admin-action" onClick={load}>Try again</button></div>}
        {loading ? <ConfigTableSkeleton columns={['Rule', 'Scope', 'Calculation', 'Priority', 'Effective period', 'Status', 'Actions']} /> : loadError ? null : filtered.length === 0 ? <FeeRulesEmptyState hasRules={data.rules.length > 0} onCreate={() => currentRule()} /> : <div className="admin-config-table-wrap"><table className="admin-table admin-config-table"><thead><tr><th>Rule</th><th>Scope</th><th>Calculation</th><th>Priority</th><th>Effective period</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{filtered.map((rule) => {
          const target = rule.scope === 'platform' ? 'All vendors' : rule.scope === 'vendor' ? data.vendors.find((item) => item.id === rule.vendor_id)?.name || 'Vendor' : rule.scope === 'site' ? `Legacy campus · ${data.sites.find((item) => item.id === rule.site_id)?.name || 'unknown'}` : data.vendorLocations.find((item) => item.id === rule.vendor_location_id);
          const targetLabel = typeof target === 'string' ? target : `Legacy location · ${target?.vendor_name || 'Vendor'} · ${target?.name || 'Location'}`;
          const dateActive = new Date(rule.active_from) <= new Date() && (!rule.active_until || new Date(rule.active_until) > new Date());
          return <tr key={rule.id}><td><strong className="admin-config-rule-name">{rule.name}</strong><small className="admin-config-rule-sub">Updated {displayDate(rule.updated_at)}</small></td><td><span className="admin-config-scope">{rule.scope === 'platform' ? <IconBuilding size={14} /> : <IconAdjustments size={14} />}{targetLabel}</span></td><td><strong>{rule.calculation_type === 'percentage' ? `${Number(rule.amount)}%` : money(rule.amount)}</strong><small className="admin-config-rule-sub">{rule.calculation_type === 'percentage' ? 'of subtotal' : 'fixed service fee'}</small></td><td>{rule.priority}</td><td><span>{displayDate(rule.active_from)}</span><small className="admin-config-rule-sub">Until {displayDate(rule.active_until)}</small></td><td><span className={`admin-config-status ${rule.is_active && dateActive ? 'is-active' : 'is-inactive'}`}><i />{!rule.is_active ? 'Inactive' : dateActive ? 'Active' : 'Scheduled / ended'}</span></td><td><button type="button" className="admin-link-cta" onClick={() => currentRule(rule)}>Edit</button></td></tr>;
        })}</tbody></table></div>}
        </section>
      </>}
      {tab === 'tax' && <>
        <section className="admin-config-metrics" aria-label="Tax rate summary"><article><span>Tax rate rules</span><strong>{loading ? <Skeleton className="admin-config-metric-skeleton" /> : data.taxRates.length}</strong><small>Vendor and platform scopes</small></article><article><span>Active rates</span><strong>{loading ? <Skeleton className="admin-config-metric-skeleton" /> : data.taxRates.filter((rate) => rate.is_active && new Date(rate.active_from) <= new Date() && (!rate.active_until || new Date(rate.active_until) > new Date())).length}</strong><small>Eligible by date and scope</small></article><article><span>Taxable base</span><strong>Menu subtotal</strong><small>Service fees are excluded</small></article></section>
        <section className="admin-card admin-config-rules"><header className="admin-config-section-head"><div><span className="admin-card__eyebrow">Live configuration</span><h2>Tax rates</h2><p>Vendor rates apply across all locations for that restaurant and override legacy campus fallbacks and the platform rate. New orders snapshot the calculated tax.</p></div><button className="admin-action admin-action--approve" type="button" onClick={() => setEditingTaxRate(null)}><IconPlus size={15} /> New rate</button></header>
        {loadError && <div className="config-error admin-config-load-error" role="alert"><IconAlertCircle size={16} />{loadError}<button type="button" className="admin-action" onClick={load}>Try again</button></div>}
        {loading && <ConfigTableSkeleton columns={['Rate', 'Scope', 'Tax', 'Effective period', 'Status', 'Actions']} />}{!loading && !loadError && data.taxRates.length === 0 && <div className="admin-config-state"><span className="admin-config-empty-icon"><IconPercentage size={20} /></span><strong>No tax rates yet</strong><span>Create a rate to apply tax to menu subtotals at checkout.</span><button type="button" className="admin-action admin-action--approve" onClick={() => setEditingTaxRate(null)}><IconPlus size={15} /> Create tax rate</button></div>}{!loading && !loadError && data.taxRates.length > 0 && <div className="admin-config-table-wrap"><table className="admin-table admin-config-table"><thead><tr><th>Rate</th><th>Scope</th><th>Tax</th><th>Effective period</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{data.taxRates.map((rate) => {
          const activeNow = rate.is_active && new Date(rate.active_from) <= new Date() && (!rate.active_until || new Date(rate.active_until) > new Date());
          const site = data.sites.find((item) => item.id === rate.site_id);
          const vendor = data.vendors.find((item) => item.id === rate.vendor_id);
          const target = rate.vendor_id ? vendor?.name || 'Vendor' : rate.site_id ? `Legacy campus · ${site?.name || 'unknown'}` : 'All vendors';
          return <tr key={rate.id}><td><strong className="admin-config-rule-name">{rate.name}</strong><small className="admin-config-rule-sub">Updated {displayDate(rate.updated_at)}</small></td><td><span className="admin-config-scope">{rate.vendor_id ? <IconBuilding size={14} /> : <IconAdjustments size={14} />}{target}</span></td><td><strong>{Number(rate.rate)}%</strong><small className="admin-config-rule-sub">of menu subtotal</small></td><td><span>{displayDate(rate.active_from)}</span><small className="admin-config-rule-sub">Until {displayDate(rate.active_until)}</small></td><td><span className={`admin-config-status ${activeNow ? 'is-active' : 'is-inactive'}`}><i />{!rate.is_active ? 'Inactive' : activeNow ? 'Active' : 'Scheduled / ended'}</span></td><td><button type="button" className="admin-link-cta" onClick={() => setEditingTaxRate(rate)}>Edit</button></td></tr>;
        })}</tbody></table></div>}
        </section>
      </>}
      {tab === 'cancellations' && <>
        <section className="admin-config-metrics" aria-label="Cancellation policy summary"><article><span>Active locations</span><strong>{loading ? <Skeleton className="admin-config-metric-skeleton" /> : data.cancellationLocations.length}</strong><small>Eligible for location policies</small></article><article><span>Custom policies</span><strong>{loading ? <Skeleton className="admin-config-metric-skeleton" /> : data.cancellationLocations.filter((location) => Boolean(location.rule)).length}</strong><small>Other locations use system defaults</small></article><article><span>Paid refund handling</span><strong>Manual</strong><small>Pending refund records are created</small></article></section>
        <section className="admin-card admin-config-rules"><header className="admin-config-section-head"><div><span className="admin-card__eyebrow">Live configuration</span><h2>Cancellation rules</h2><p>Rules are scoped to vendor locations. A paid cancellation creates a pending refund record; refunds are not automatically sent.</p></div><span className="admin-config-section-tag"><IconBan size={14} /> Location policies</span></header>
        {loading && <ConfigTableSkeleton className="admin-cancellation-table" columns={['Vendor location', 'Cutoff', 'After payment', 'Default refund', 'Admin override', 'Status', 'Actions']} />}{!loading && loadError && <div className="admin-config-state"><strong>Could not load cancellation rules</strong><span>Refresh the configuration to try again.</span></div>}{!loading && !loadError && data.cancellationLocations.length === 0 && <div className="admin-config-state"><strong>No active vendor locations</strong><span>Cancellation policies can be configured when active locations are available.</span></div>}{!loading && !loadError && data.cancellationLocations.length > 0 && <div className="admin-config-table-wrap"><table className="admin-table admin-config-table admin-cancellation-table"><thead><tr><th>Vendor location</th><th>Cutoff</th><th>After payment</th><th>Default refund</th><th>Admin override</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{data.cancellationLocations.map((location) => {
          const policy = location.rule || DEFAULT_CANCELLATION_RULE;
          return <tr key={location.id}><td><strong className="admin-config-rule-name">{location.vendor_name}</strong><small className="admin-config-rule-sub">{location.location_name}</small></td><td>{policy.cutoff_minutes_before_collection} min</td><td>{policy.allow_cancel_after_payment ? 'Allowed' : 'Blocked'}</td><td>{Number(policy.default_refund_percentage)}%</td><td>{policy.admin_override_allowed ? 'Allowed' : 'Blocked'}</td><td><span className={`admin-config-status ${location.rule ? 'is-active' : 'is-inactive'}`}><i />{location.rule ? 'Configured' : 'System default'}</span></td><td><button type="button" className="admin-link-cta" onClick={() => setEditingCancellation(location)}>{location.rule ? 'Edit' : 'Configure'}</button></td></tr>;
        })}</tbody></table></div>}
        </section>
      </>}
      {tab === 'notifications' && <>
        <section className="admin-config-metrics" aria-label="Notification template summary"><article><span>Notification events</span><strong>{loading ? <Skeleton className="admin-config-metric-skeleton" /> : data.templates.length}</strong><small>Registered in the server catalog</small></article><article><span>Email events</span><strong>{loading ? <Skeleton className="admin-config-metric-skeleton" /> : data.templates.filter((template) => template.enabled_channels.includes('email')).length}</strong><small>Uses the existing email sender</small></article><article><span>Custom messages</span><strong>{loading ? <Skeleton className="admin-config-metric-skeleton" /> : data.templates.filter((template) => template.customized).length}</strong><small>Audited overrides</small></article></section>
        <section className="admin-card admin-config-rules"><header className="admin-config-section-head"><div><span className="admin-card__eyebrow">Connected notification events</span><h2>Notification messages</h2><p>Text overrides use the registered event variables. Existing delivery preferences and supported channels remain in effect.</p></div></header>
        <div className="admin-config-filters"><label className="admin-config-search"><IconBell size={16} /><input value={notificationQuery} onChange={(event) => setNotificationQuery(event.target.value)} placeholder="Search event or message…" aria-label="Search notification templates" /></label><button type="button" className="admin-action admin-config-refresh" onClick={load} disabled={loading}><IconRefresh size={15} /> Refresh</button></div>
        {loadError && <div className="config-error admin-config-load-error" role="alert"><IconAlertCircle size={16} />{loadError}<button type="button" className="admin-action" onClick={load}>Try again</button></div>}
        {loading && <ConfigTableSkeleton className="admin-notification-templates" columns={['Event', 'Message', 'Channels', 'Status', 'Actions']} />}{!loading && !loadError && filteredTemplates.length === 0 && <div className="admin-config-state"><span className="admin-config-empty-icon"><IconBell size={20} /></span><strong>No notification events match</strong><span>Try another event key or message search.</span></div>}{!loading && !loadError && filteredTemplates.length > 0 && <div className="admin-config-table-wrap"><table className="admin-table admin-config-table admin-notification-templates"><thead><tr><th>Event</th><th>Message</th><th>Channels</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{filteredTemplates.map((template) => <tr key={template.event_key}><td><strong className="admin-config-rule-name">{template.event_key}</strong><small className="admin-config-rule-sub">{template.category}</small></td><td><strong className="admin-config-rule-name">{template.title_template}</strong><small className="admin-config-rule-sub admin-config-template-body">{template.body_template}</small></td><td><span className="admin-config-channels">{template.enabled_channels.map((channel) => <span key={channel}>{channel === 'in_app' ? 'In app' : 'Email'}</span>)}</span></td><td><span className={`admin-config-status ${template.customized ? 'is-active' : 'is-inactive'}`}><i />{template.customized ? 'Customized' : 'Catalog default'}</span></td><td><button type="button" className="admin-link-cta" onClick={() => setEditingNotification(template)}>Edit message</button></td></tr>)}</tbody></table></div>}
        </section>
      </>}
      <aside className="admin-card admin-config-audit"><header className="admin-config-audit__head"><span className="admin-config-audit__icon"><IconHistory size={17} /></span><div><span className="admin-card__eyebrow">Change history</span><h2>Recent {sectionLabel} updates</h2></div></header>{loading ? <ConfigAuditSkeleton /> : selectedLogs.length ? <ul>{selectedLogs.map((entry) => <li key={entry.id}><span className="admin-config-audit__dot" /><div><strong>{entry.actor_name || 'Administrator'} {entry.action === 'INSERT' ? 'created a rule' : 'updated a rule'}</strong><p>{entry.reason || 'Configuration change'}</p><time>{displayDate(entry.created_at)}</time></div></li>)}</ul> : <div className="admin-config-audit__empty">No {sectionLabel} changes have been recorded yet.</div>}<p className="admin-config-audit__foot"><IconCheck size={14} /> Each saved change records the administrator, reason and before/after values.</p></aside>
    </div>
    {editing !== undefined && <FeeRuleModal key={editing?.id || 'new'} rule={editing} sites={data.sites} vendors={data.vendors} locations={data.vendorLocations} onClose={() => setEditing(undefined)} onSaved={async () => { setEditing(undefined); setSaveNotice('Service-fee rule saved and audit logged.'); await load(); }} />}
    {editingTaxRate !== undefined && <TaxRateModal key={editingTaxRate?.id || 'new-tax'} rate={editingTaxRate} sites={data.sites} vendors={data.vendors} onClose={() => setEditingTaxRate(undefined)} onSaved={async () => { setEditingTaxRate(undefined); setSaveNotice('Tax rate saved and audit logged.'); await load(); }} />}
    {editingNotification && <NotificationTemplateModal key={editingNotification.event_key} template={editingNotification} onClose={() => setEditingNotification(undefined)} onSaved={async () => { setEditingNotification(undefined); setSaveNotice('Notification message saved and audit logged.'); await load(); }} />}
    {editingCancellation && <CancellationRuleModal key={editingCancellation.id} location={editingCancellation} onClose={() => setEditingCancellation(undefined)} onSaved={async () => { setEditingCancellation(undefined); setSaveNotice('Cancellation rule saved and audit logged.'); await load(); }} />}
  </main>;
}
