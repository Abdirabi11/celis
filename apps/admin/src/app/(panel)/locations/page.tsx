import { PlaceholderPage } from '@/components/placeholder-page';
import { openSection } from '@/server/staff';

export default async function LocationsPage() {
  await openSection('/locations');
  return <PlaceholderPage section="locations" />;
}
