import { NavLink, Outlet } from 'react-router-dom';
import { IconChartBar, IconReceipt, IconWallet } from '@tabler/icons-react';
import PageContainer from '../../components/layout/PageContainer.jsx';
import './finance-workspace.css';

const ITEMS = [
  { to: '/finance', label: 'Approvals', Icon: IconReceipt, end: true },
  { to: '/finance/report', label: 'Corporate report', Icon: IconChartBar },
];

export default function FinanceWorkspaceLayout() {
  return (
    <PageContainer className="finance-workspace-page">
      <div className="finance-workspace">
        <aside className="finance-workspace__sidebar">
          <div className="finance-workspace__brand">
            <span className="finance-workspace__brand-icon"><IconWallet size={19} /></span>
            <div>
              <span>Merchant Munchies</span>
              <strong>Finance workspace</strong>
            </div>
          </div>
          <nav className="finance-workspace__nav" aria-label="Finance workspace navigation">
            {ITEMS.map(({ to, label, Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) => `finance-workspace__link${isActive ? ' is-active' : ''}`}
              >
                <Icon size={18} stroke={1.8} />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
          <span className="finance-workspace__role">Finance</span>
        </aside>
        <main className="finance-workspace__content">
          <Outlet />
        </main>
      </div>
    </PageContainer>
  );
}
