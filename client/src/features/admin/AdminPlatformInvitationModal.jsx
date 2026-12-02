import { useState } from 'react';
import AdminDropdown from '../../components/ui/AdminDropdown.jsx';
import ModalProgressOverlay from './ModalProgressOverlay.jsx';

const roleOptions = [
  { value: 'support', label: 'Technical Support' },
  { value: 'auditor', label: 'System Auditor' },
];

export default function AdminPlatformInvitationModal({ onClose, onSubmit, submitting = false }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('support');
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');
    try { await onSubmit({ email: email.trim(), role }); }
    catch (submitError) { setError(submitError.message || 'Could not send the invitation. Please try again.'); }
  };

  return <div className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="platform-invitation-title">
    <div className="admin-modal__overlay" onClick={() => !submitting && onClose()} />
    <div className="admin-modal__card">
      <header className="admin-modal__head"><div>
        <h3 id="platform-invitation-title" className="admin-modal__title">Invite platform staff</h3>
        <p className="admin-modal__sub">Send a single-use invitation that expires after three South African business days.</p>
      </div></header>
      {error && <div className="vendor-form-error" role="alert">{error}</div>}
      <div className="admin-form-grid">
        <label className="admin-modal__field admin-modal__field--full"><span>Invitee email</span><input id="platform-invite-email" autoFocus className="admin-input" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <div className="admin-modal__field"><AdminDropdown label="Platform role" options={roleOptions} value={role} onChange={setRole} /></div>
      </div>
      <p className="admin-platform-invite__note">Only Support and Auditor roles can be granted through this invitation. Admin and Finance access must continue through the existing controlled provisioning process.</p>
      <footer className="admin-modal__foot">
        <button type="button" className="admin-action" onClick={onClose} disabled={submitting}>Cancel</button>
        <button type="button" className="admin-action admin-action--approve" disabled={submitting || !email.trim()} onClick={submit}>{submitting ? 'Sending…' : 'Send invitation'}</button>
      </footer>
      <ModalProgressOverlay active={submitting} messages={['Creating invitation...', 'Sending email...', 'Almost there...']} />
    </div>
  </div>;
}
