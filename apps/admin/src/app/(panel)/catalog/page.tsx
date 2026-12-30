import { CatalogEditor } from '@/components/catalog/catalog-editor';
import { getMessages } from '@/server/messages';
import { callApi, openSection } from '@/server/staff';

export default async function CatalogPage() {
  await openSection('/catalog');
  const { nav, catalog } = await getMessages();
  const { categories } = await callApi('GET /v1/admin/categories');
  return (
    <>
      <h1 className="text-2xl font-semibold">{nav.catalog}</h1>
      <p className="mt-1 mb-6 max-w-prose text-sm text-muted-foreground">{catalog.hint}</p>
      <CatalogEditor categories={categories} />
    </>
  );
}
