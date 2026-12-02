import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { IconBrandGoogle, IconMail, IconUser } from '@tabler/icons-react';
import { useAuth } from '../../hooks/useAuth.js';
import {
  acceptPlatformInvitation,
  getPlatformInvitation,
  registerAndAcceptPlatformInvitation,
} from '../../services/platformInvitationApi.js';
import Input from '../../components/Input.jsx';
import PasswordInput from '../../components/PasswordInput.jsx';
import PrimaryButton from '../../components/PrimaryButton.jsx';
import GlassTooltip from '../../components/GlassTooltip.jsx';
import '../vendor/vendor-invitation.css';

const ROLE_LABELS = { support: 'Technical Support', auditor: 'System Auditor' };
const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

export default function PlatformInvitationPage() {
  const { token: invitationToken } = useParams();
  const location = useLocation();
  const { user, session, isEmailVerified, signIn, signInWithGoogle, signOut } = useAuth();
  const [invitation, setInvitation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [invitationError, setInvitationError] = useState('');
  const [mode, setMode] = useState('signup');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [accepted, setAccepted] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    getPlatformInvitation(invitationToken, { signal: controller.signal })
      .then((response) => setInvitation(response.invitation))
      .catch((requestError) => {
        if (!controller.signal.aborted && requestError.name !== 'AbortError') {
          setInvitationError(requestError.message || 'This invitation is not available.');
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [invitationToken]);

  async function redeem(accessToken, account) {
    if (normalizeEmail(account?.email) !== normalizeEmail(invitation?.email)) {
      setError(`Sign in with ${invitation?.email} to accept this invitation.`);
      setBusy(false);
      return;
    }
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await acceptPlatformInvitation(invitationToken, { token: accessToken });
      setAccepted(response.invitation);
    } catch (requestError) {
      setError(requestError.message || 'Could not accept this invitation. Please try again.');
    } finally { setBusy(false); }
  }

  async function handleSignIn(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const data = await signIn(invitation.email, password);
      await redeem(data.session?.access_token, data.user);
    } catch (requestError) {
      setError(requestError.message || 'Could not sign in. Check your password and try again.');
      setBusy(false);
    }
  }

  async function handleSignUp(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const response = await registerAndAcceptPlatformInvitation(invitationToken, { fullName: name.trim(), password });
      setAccepted(response.invitation);
      try { await signIn(invitation.email, password); } catch {
        setMessage('Your invitation is accepted. Sign in with your new account to continue.');
      }
    } catch (requestError) {
      if (requestError.code === 'ACCOUNT_EXISTS') {
        setMode('signin'); setMessage(requestError.message);
      } else setError(requestError.message || 'Could not create your account. Please try again.');
    } finally { setBusy(false); }
  }

  const hasMatchingAccount = user && normalizeEmail(user.email) === normalizeEmail(invitation?.email);
  const roleLabel = ROLE_LABELS[invitation?.role] || invitation?.role;
  const workspacePath = accepted?.role === 'auditor' ? '/audit' : '/support';
  const workspaceLink = user ? workspacePath : `/login?returnTo=${encodeURIComponent(workspacePath)}`;

  if (loading) return <p className="auth-subtitle" role="status">Loading invitation…</p>;
  if (invitationError) return <>
    <h1 className="auth-heading">Invitation unavailable</h1>
    <p className="auth-subtitle" role="alert">{invitationError}</p>
    <Link to="/" className="auth-back">Return to Merchant Munchies</Link>
  </>;
  if (accepted) return <>
    <p className="vendor-invitation__eyebrow">Invitation accepted</p>
    <h1 className="auth-heading">Your staff access is ready</h1>
    <p className="auth-subtitle">You accepted the {ROLE_LABELS[accepted.role] || accepted.role} invitation for {invitation.email}.</p>
    {message && <p className="vendor-invitation__notice" role="status">{message}</p>}
    <p className="vendor-invitation__proof-note">The role is attached to your account. Open your role-specific workspace to continue.</p>
    <Link to={workspaceLink} className="vendor-invitation__continue">{user ? `Open ${roleLabel} workspace` : 'Sign in to open your workspace'}</Link>
  </>;

  return <>
    <p className="vendor-invitation__eyebrow">Platform staff invitation</p>
    <h1 className="auth-heading">Join Merchant Munchies</h1>
    <p className="auth-subtitle vendor-invitation__summary">
      You are invited as <strong>{roleLabel}</strong> using <strong>{invitation.email}</strong>.
      This single-use invitation expires {new Intl.DateTimeFormat('en-ZA', { dateStyle: 'medium', timeZone: 'Africa/Johannesburg' }).format(new Date(invitation.expires_at))} (South African time).
    </p>
    <p className="vendor-invitation__proof-note">This secure link verifies the invited email. Create an account or sign in with the invited address to accept.</p>
    {user ? hasMatchingAccount ? <>
      {!isEmailVerified && <p className="vendor-invitation__notice" role="status">This invitation link verifies the invited email when you accept.</p>}
      <PrimaryButton disabled={busy} onClick={() => redeem(session?.access_token, user)}>{busy ? 'Accepting…' : 'Accept invitation'}</PrimaryButton>
    </> : <>
      <p className="vendor-invitation__error" role="alert">You are signed in as {user.email}. Sign out and use the invited email address.</p>
      <button type="button" className="auth-google-btn" onClick={signOut}>Sign out</button>
    </> : <>
      <GlassTooltip message={error} type="error" banner onClose={() => setError('')} autoClose />
      <form className="auth-form" onSubmit={mode === 'signin' ? handleSignIn : handleSignUp}>
        {message && <p className="vendor-invitation__notice" role="status">{message}</p>}
        {mode === 'signup' && <Input label="Full name" icon={IconUser} type="text" autoComplete="name" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} required />}
        <Input label="Email address" icon={IconMail} type="email" value={invitation.email} readOnly aria-readonly="true" />
        <PasswordInput label="Password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} maxLength={mode === 'signup' ? 128 : undefined} value={password} onChange={(event) => setPassword(event.target.value)} minLength={mode === 'signup' ? 8 : undefined} required />
        <PrimaryButton type="submit" disabled={busy || (mode === 'signup' && password.length < 8)}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create account and continue' : 'Sign in and accept'}</PrimaryButton>
      </form>
      {mode === 'signin' && <>
        <div className="auth-divider"><span>or continue with</span></div>
        <button type="button" className="auth-google-btn" onClick={() => signInWithGoogle(location.pathname)}><IconBrandGoogle size={18} stroke={2} /><span>Continue with Google</span></button>
        <Link className="auth-forgot vendor-invitation__forgot" to={`/forgot-password?returnTo=${encodeURIComponent(location.pathname)}`}>Forgot your password?</Link>
      </>}
      <p className="auth-footer vendor-invitation__switch">
        {mode === 'signin' ? 'New to Merchant Munchies?' : 'Already have an account?'}{' '}
        <button type="button" className="auth-link" onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError(''); setMessage(''); }}>{mode === 'signin' ? 'Create account' : 'Sign in'}</button>
      </p>
    </>}
    <p className="vendor-invitation__advisory">This invitation grants only the platform role shown above. It does not grant vendor or administrator access.</p>
  </>;
}
