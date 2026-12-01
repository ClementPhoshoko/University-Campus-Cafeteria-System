import PageHeader from '../../components/layout/PageHeader.jsx';
import { CorporateReport } from '../admin/AdminReportsPage.jsx';

export default function FinanceCorporateReportPage() {
  return (
    <div className="finance-report-page">
      <PageHeader
        eyebrow="Finance · Reporting"
        title="Corporate catering report"
        subtitle="Review corporate orders, cost-centre spending, vendor revenue, and upcoming events."
      />
      <CorporateReport approvalPath="/finance" />
    </div>
  );
}
