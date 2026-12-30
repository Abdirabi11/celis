import { PlaceholderPage } from '@/components/placeholder-page';
import { openSection } from '@/server/staff';

export default async function AuditLogPage() {
  await openSection('/audit-log');
  return <PlaceholderPage section="auditLog" />;
}
