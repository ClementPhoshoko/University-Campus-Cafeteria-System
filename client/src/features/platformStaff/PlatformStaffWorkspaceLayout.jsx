import { NavLink, Outlet } from 'react-router-dom';
import { IconFileSearch, IconHeadset, IconShieldCheck } from '@tabler/icons-react';
import PageContainer from '../../components/layout/PageContainer.jsx';
import './platform-staff-workspace.css';

const WORKSPACES = {
  support: {
    label: 'Support',
    title: 'Support workspace',
    description: 'Customer care and case handling',
    path: '/support',
    navLabel: 'Support desk',
    Icon: IconHeadset,
  },
  auditor: {
    label: 'Auditor',
    title: 'Audit workspace',
    description: 'Read-only platform review',
    path: '/audit',
    navLabel: 'Audit overview',
    Icon: IconFileSearch,
  },
};

export default function PlatformStaffWorkspaceLayout({ role }) {
  const workspace = WORKSPACES[role] || WORKSPACES.support;
  const WorkspaceIcon = workspace.Icon;

  return (
    <PageContainer className="platform-staff-page">
      <div className={`platform-staff platform-staff--${role}`}>
        <aside className="platform-staff__sidebar">
          <div className="platform-staff__brand">
            <span className="platform-staff__brand-icon"><IconShieldCheck size={19} stroke={1.8} /></span>
            <span className="platform-staff__brand-copy">
              <span>Merchant Munchies</span>
              <strong>{workspace.title}</strong>
            </span>
          </div>
          <nav className="platform-staff__nav" aria-label={`${workspace.label} workspace navigation`}>
            <NavLink to={workspace.path} end className={({ isActive }) => `platform-staff__link${isActive ? ' is-active' : ''}`}>
              <WorkspaceIcon size={18} stroke={1.8} />
              <span>{workspace.navLabel}</span>
            </NavLink>
          </nav>
          <span className="platform-staff__role">{workspace.label}</span>
        </aside>
        <main className="platform-staff__content"><Outlet /></main>
      </div>
    </PageContainer>
  );
}
