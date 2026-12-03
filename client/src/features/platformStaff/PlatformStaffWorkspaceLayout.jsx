import { NavLink, Outlet } from 'react-router-dom';
import { IconChartBar, IconFileSearch, IconHeadset, IconShieldCheck } from '@tabler/icons-react';
import PageContainer from '../../components/layout/PageContainer.jsx';
import './platform-staff-workspace.css';

const WORKSPACES = {
  support: {
    label: 'Support',
    title: 'Support workspace',
    description: 'Customer care and case handling',
    path: '/support',
    navItems: [{ path: '/support', label: 'Support desk', Icon: IconHeadset }],
    Icon: IconHeadset,
  },
  auditor: {
    label: 'Auditor',
    title: 'Audit workspace',
    description: 'Read-only platform review',
    path: '/audit',
    navItems: [
      { path: '/audit', label: 'Audit overview', Icon: IconFileSearch },
      { path: '/audit/reports', label: 'Operational reports', Icon: IconChartBar },
    ],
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
            {(workspace.navItems || [{ path: workspace.path, label: workspace.label, Icon: WorkspaceIcon }]).map((item) => {
              const LinkIcon = item.Icon;
              return (
                <NavLink key={item.path} to={item.path} end className={({ isActive }) => `platform-staff__link${isActive ? ' is-active' : ''}`}>
                  <LinkIcon size={18} stroke={1.8} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
          <span className="platform-staff__role">{workspace.label}</span>
        </aside>
        <main className="platform-staff__content"><Outlet /></main>
      </div>
    </PageContainer>
  );
}
