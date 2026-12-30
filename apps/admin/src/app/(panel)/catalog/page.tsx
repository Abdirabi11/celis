import { PlaceholderPage } from '@/components/placeholder-page';
import { openSection } from '@/server/staff';

export default async function CatalogPage() {
  await openSection('/catalog');
  return <PlaceholderPage section="catalog" />;
}
