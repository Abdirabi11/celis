import { PlaceholderPage } from '@/components/placeholder-page';
import { openSection } from '@/server/staff';

export default async function BannedTermsPage() {
  await openSection('/banned-terms');
  return <PlaceholderPage section="bannedTerms" />;
}
