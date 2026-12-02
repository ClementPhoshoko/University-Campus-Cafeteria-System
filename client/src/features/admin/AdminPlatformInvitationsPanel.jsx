import { useCallback, useEffect, useState } from 'react';
import { IconMail, IconPlus, IconRefresh, IconX } from '@tabler/icons-react';
import { useAuth } from '../../hooks/useAuth.js';
import { createPlatformInvitation, listPlatformInvitations, revokePlatformInvitation } from '../../services/adminApi.js';
import AdminPlatformInvitationModal from './AdminPlatformInvitationModal.jsx';

const ROLE_LABELS = { support: 'Technical Support', auditor: 'System Auditor' };
const expiryDate = (value) => new Intl.DateTimeFormat('en-ZA', { dateStyle: 'medium', timeZone: 'Africa/Johannesburg' }).format(new Date(value));

export default function AdminPlatformInvitationsPanel() {
  const { session } = useAuth();
  const token = session?.access_token;
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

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

  const sendInvitation = async (payload) => {
    setBusy(true); setNotice('');
    try {
      const response = await createPlatformInvitation(token, payload);
      setInvitations((current) => [response.invitation, ...current.filter((item) => item.email !== response.invitation.email || item.role !== response.invitation.role || item.status !== 'pending')].slice(0, 20));
      setNotice(`Invitation sent to ${response.invitation.email}.`);
      setModalOpen(false);
    } finally { setBusy(false); }
  };

  const revoke = async (invitation) => {
    if (!window.confirm(`Revoke the ${ROLE_LABELS[invitation.role] || invitation.role} invitation for ${invitation.email}?`)) return;
    setBusy(true); setNotice(''); setError('');
    try {
      await revokePlatformInvitation(token, invitation.id);
      setInvitations((current) => current.map((item) => item.id === invitation.id ? { ...item, status: 'revoked' } : item));
      setNotice(`Invitation for ${invitation.email} was revoked.`);
    } catch (revokeError) { setError(revokeError.message || 'Could not revoke this invitation.'); }
    finally { setBusy(false); }
  };

  return <section className="admin-platform-invites admin-card admin-card--full" aria-labelledby="admin-platform-invites-title">
    <header className="admin-card__head">
      <div><span className="admin-card__eyebrow">Identity &amp; access</span><h3 id="admin-platform-invites-title" className="admin-card__title">Platform staff invitations</h3><p className="admin-platform-invites__intro">Invite support and auditor staff by email. Access is granted only when the single-use link is accepted.</p></div>
      <div className="admin-platform-invites__actions">
        <button type="button" className="admin-action admin-action--ghost" onClick={load} disabled={loading || busy}><IconRefresh size={14} /> Refresh</button>
        <button type="button" className="admin-action admin-action--approve" onClick={() => setModalOpen(true)}><IconPlus size={14} /> Invite staff</button>
      </div>
    </header>
    {notice && <p className="admin-platform-invites__notice" role="status">{notice}</p>}
    {error && <p className="admin-platform-invites__error" role="alert">{error}</p>}
    {loading ? <div className="admin-platform-invites__loading" role="status" aria-label="Loading invitations" aria-busy="true">{[0, 1, 2].map((key) => <div className="admin-platform-invites__skeleton" key={key}><span className="skeleton skeleton--text" /><span className="skeleton skeleton--text" /><span className="skeleton skeleton--text" /></div>)}</div>
      : invitations.length ? <div className="admin-platform-invites__list">{invitations.map((invitation) => <div className="admin-platform-invites__row" key={invitation.id}>
        <span className="admin-platform-invites__icon"><IconMail size={17} /></span>
        <div className="admin-platform-invites__identity"><strong>{invitation.email}</strong><span>{ROLE_LABELS[invitation.role] || invitation.role} · {invitation.status}{invitation.status === 'pending' ? ` · Expires ${expiryDate(invitation.expires_at)} (SAST)` : ''}</span></div>
        {invitation.status === 'pending' && <button type="button" className="admin-action admin-action--ghost-danger" disabled={busy} onClick={() => revoke(invitation)}><IconX size={14} /> Revoke</button>}
      </div>)}</div>
      : <div className="admin-platform-invites__empty">No platform staff invitations yet.</div>}
    {modalOpen && <AdminPlatformInvitationModal onClose={() => !busy && setModalOpen(false)} onSubmit={sendInvitation} submitting={busy} />}
  </section>;
}
