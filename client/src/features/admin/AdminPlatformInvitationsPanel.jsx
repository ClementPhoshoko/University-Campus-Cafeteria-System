import { useCallback, useEffect, useState } from 'react';
import { IconMail, IconRefresh, IconX } from '@tabler/icons-react';
import { useAuth } from '../../hooks/useAuth.js';
import { useConfirm } from '../../components/confirmation/ConfirmProvider.jsx';
import { createPlatformInvitation, listPlatformInvitations, revokePlatformInvitation } from '../../services/adminApi.js';
import AdminDropdown from '../../components/ui/AdminDropdown.jsx';
import ModalProgressOverlay from './ModalProgressOverlay.jsx';

const ROLE_LABELS = { support: 'Technical Support', auditor: 'System Auditor' };
const ROLE_OPTIONS = [
  { value: 'support', label: 'Technical Support' },
  { value: 'auditor', label: 'System Auditor' },
];
const expiryDate = (value) => new Intl.DateTimeFormat('en-ZA', { dateStyle: 'medium', timeZone: 'Africa/Johannesburg' }).format(new Date(value));

export default function AdminPlatformInvitationsPanel() {
  const { session } = useAuth();
  const confirm = useConfirm();
  const token = session?.access_token;
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progressMessages, setProgressMessages] = useState(['Creating invitation...', 'Sending email...', 'Almost there...']);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('support');
  const pendingCount = invitations.filter((item) => item.status === 'pending').length;
  const acceptedCount = invitations.filter((item) => item.status === 'accepted').length;

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError('');
    try {
      const response = await listPlatformInvitations(token, { page: 1, limit: 20 });
      setInvitations(response.invitations || []);
    } catch (loadError) { setError(loadError.message || 'Could not load platform invitations.'); }
    finally { setLoading(false); }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const sendInvitation = async (event) => {
    event.preventDefault();
    if (!email.trim() || busy) return;
    setBusy(true); setNotice(''); setError('');
    setProgressMessages(['Creating invitation...', 'Sending email...', 'Almost there...']);
    try {
      const response = await createPlatformInvitation(token, { email: email.trim(), role });
      setInvitations((current) => [response.invitation, ...current.filter((item) => item.email !== response.invitation.email || item.role !== response.invitation.role || item.status !== 'pending')].slice(0, 20));
      setNotice(`Invitation sent to ${response.invitation.email}.`);
      setEmail('');
    } catch (sendError) { setError(sendError.message || 'Could not send the invitation. Please try again.'); }
    finally { setBusy(false); }
  };

  const revoke = async (invitation) => {
    const accepted = await confirm({
      title: 'Revoke this invitation?',
      message: `The ${ROLE_LABELS[invitation.role] || invitation.role} invitation sent to ${invitation.email} will no longer be usable.`,
      confirmLabel: 'Revoke invitation',
      tone: 'danger',
    });
    if (!accepted || busy) return;
    setBusy(true); setNotice(''); setError('');
    setProgressMessages(['Revoking invitation...', 'Updating access records...', 'Almost there...']);
    try {
      await revokePlatformInvitation(token, invitation.id);
      setInvitations((current) => current.map((item) => item.id === invitation.id ? { ...item, status: 'revoked' } : item));
      setNotice(`Invitation for ${invitation.email} was revoked.`);
    } catch (revokeError) { setError(revokeError.message || 'Could not revoke this invitation.'); }
    finally { setBusy(false); }
  };

  return <section className="admin-platform-invites admin-card admin-card--full" aria-label="Platform invitations">
    <header className="admin-platform-invites__head">
      <div className="admin-platform-invites__head-copy">
        <span className="admin-card__title">Support &amp; Auditor access</span>
        <span className="admin-platform-invites__intro">Manage invitations for platform support and audit roles.</span>
      </div>
      <div className="admin-platform-invites__counters" aria-label="Invitation counts">
        <span><strong>{pendingCount}</strong> pending</span>
        <span><strong>{acceptedCount}</strong> accepted</span>
      </div>
    </header>
    <form className="admin-platform-invites__form" onSubmit={sendInvitation}>
      <div className="admin-platform-invites__form-body">
        <div className="admin-platform-invites__fields">
          <label className="admin-platform-invites__field"><span>Invitee email</span><input className="admin-input" type="email" autoComplete="email" required maxLength={254} placeholder="name@company.com" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <div className="admin-platform-invites__field"><AdminDropdown label="Platform role" options={ROLE_OPTIONS} value={role} onChange={setRole} /></div>
        </div>
        <p className="admin-platform-invite__note">The invitation expires after three South African business days. Admin and Finance access continue through the controlled provisioning process.</p>
        <div className="admin-platform-invites__form-footer">
          <button type="submit" className="admin-action admin-action--approve" disabled={busy || !email.trim()}>{busy ? 'Sending…' : 'Send invitation'}</button>
        </div>
      </div>
    </form>

    <div className="admin-platform-invites__list-section">
      <header className="admin-platform-invites__list-head">
        <h3 className="admin-platform-invites__list-title">Recent invitations</h3>
        <button type="button" className="admin-action admin-action--ghost" onClick={load} disabled={loading || busy}><IconRefresh size={14} /> Refresh</button>
      </header>
      {notice && <p className="admin-platform-invites__notice" role="status">{notice}</p>}
      {error && <p className="admin-platform-invites__error" role="alert">{error}</p>}
      {loading ? <div className="admin-platform-invites__loading" role="status" aria-label="Loading invitations" aria-busy="true">{[0, 1, 2].map((key) => <div className="admin-platform-invites__skeleton" key={key}><span className="skeleton skeleton--text" /><span className="skeleton skeleton--text" /><span className="skeleton skeleton--text" /></div>)}</div>
        : invitations.length ? <div className="admin-platform-invites__list">{invitations.map((invitation) => <div className="admin-platform-invites__row" key={invitation.id}>
          <span className="admin-platform-invites__icon"><IconMail size={17} /></span>
          <div className="admin-platform-invites__identity"><strong>{invitation.email}</strong><span>{ROLE_LABELS[invitation.role] || invitation.role} · {invitation.status}{invitation.status === 'pending' ? ` · Expires ${expiryDate(invitation.expires_at)} (SAST)` : ''}</span></div>
          {invitation.status === 'pending' && <button type="button" className="admin-action admin-action--ghost-danger" disabled={busy} onClick={() => revoke(invitation)}><IconX size={14} /> Revoke</button>}
        </div>)}</div>
        : <div className="admin-platform-invites__empty">No invitations yet.</div>}
    </div>
    <ModalProgressOverlay active={busy} messages={progressMessages} />
  </section>;
}
