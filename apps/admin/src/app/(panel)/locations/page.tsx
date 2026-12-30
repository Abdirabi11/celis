import { LocationsEditor } from '@/components/settings/locations-editor';
import { getMessages } from '@/server/messages';
import { callApi, openSection } from '@/server/staff';

export default async function LocationsPage() {
  await openSection('/locations');
  const { nav, places } = await getMessages();
  const { regions } = await callApi('GET /v1/admin/locations');
  return (
    <>
      <h1 className="text-2xl font-semibold">{nav.locations}</h1>
      <p className="mt-1 mb-6 max-w-prose text-sm text-muted-foreground">{places.hint}</p>
      <LocationsEditor regions={regions} />
    </>
  );
}
