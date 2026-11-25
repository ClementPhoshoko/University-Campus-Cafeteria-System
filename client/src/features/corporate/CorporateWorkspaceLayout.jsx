import { IconBuilding, IconClock, IconFileText } from '@tabler/icons-react';
import './corporate-workspace.css';

const ITEMS = [
  { id: 'requests', label: 'My requests', Icon: IconClock },
  { id: 'new', label: 'New request', Icon: IconFileText },
];

export default function CorporateWorkspaceLayout({ activeView, onNavigate, children }) {
  return (
    <div className="corporate-workspace">
      <aside className="corporate-workspace__sidebar">
        <div className="corporate-workspace__brand">
          <span className="corporate-workspace__brand-icon"><IconBuilding size={19} /></span>
          <div>
            <span>Corporate services</span>
            <strong>Catering</strong>
          </div>
        </div>
        <nav className="corporate-workspace__nav" aria-label="Catering navigation">
          {ITEMS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className={`corporate-workspace__link${activeView === id ? ' is-active' : ''}`}
              aria-current={activeView === id ? 'page' : undefined}
              onClick={() => onNavigate(id)}
            >
              <Icon size={18} stroke={1.8} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <span className="corporate-workspace__role">Catering requester</span>
      </aside>
      <main className="corporate-workspace__content">{children}</main>
    </div>
  );
}
