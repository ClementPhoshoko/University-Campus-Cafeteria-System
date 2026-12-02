import { IconHeadset, IconTicket } from '@tabler/icons-react';

export default function SupportWorkspacePage() {
  return (
    <div className="platform-staff-home">
      <header className="platform-staff-home__header">
        <span className="platform-staff-home__eyebrow">Technical support</span>
        <h1>Support desk</h1>
        <p>Work with assigned support cases and the order context needed to resolve them.</p>
      </header>
      <section className="platform-staff-home__panel" aria-labelledby="support-queue-title">
        <span className="platform-staff-home__panel-icon"><IconTicket size={21} stroke={1.8} /></span>
        <div>
          <h2 id="support-queue-title">Your case queue is being connected</h2>
          <p>The support case workflow is the next delivery step. Assigned cases and case-scoped order details will appear here when that workflow is connected.</p>
        </div>
        <IconHeadset className="platform-staff-home__watermark" size={74} stroke={1.1} aria-hidden="true" />
      </section>
    </div>
  );
}
