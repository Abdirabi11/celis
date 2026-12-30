import { OpenById } from '@/components/moderation/open-by-id';
import { getMessages } from '@/server/messages';
import { openSection } from '@/server/staff';

export default async function ListingsPage() {
  await openSection('/listings');
  const { nav } = await getMessages();
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">{nav.listings}</h1>
      <OpenById section="listings" />
    </>
  );
}
