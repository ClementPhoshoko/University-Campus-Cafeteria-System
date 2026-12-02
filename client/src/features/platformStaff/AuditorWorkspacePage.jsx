import { IconFileSearch, IconEye } from '@tabler/icons-react';

export default function AuditorWorkspacePage() {
  return (
    <div className="platform-staff-home">
      <header className="platform-staff-home__header">
        <span className="platform-staff-home__eyebrow">System audit</span>
        <h1>Audit overview</h1>
        <p>Review platform activity through a read-only auditor workspace.</p>
      </header>
      <section className="platform-staff-home__panel" aria-labelledby="audit-feed-title">
        <span className="platform-staff-home__panel-icon"><IconEye size={21} stroke={1.8} /></span>
        <div>
          <h2 id="audit-feed-title">Read-only audit access is being connected</h2>
          <p>The auditor-specific event feed and approved report access are the next delivery step. No administrative actions are available in this workspace.</p>
        </div>
        <IconFileSearch className="platform-staff-home__watermark" size={74} stroke={1.1} aria-hidden="true" />
      </section>
    </div>
  );
}
