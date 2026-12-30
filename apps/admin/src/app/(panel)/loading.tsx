import { Skeleton } from '@/components/ui/skeleton';
import { getMessages } from '@/server/messages';

export default async function PanelLoading() {
  const { common } = await getMessages();
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">{common.loading}</span>
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-32 w-full max-w-2xl" />
    </div>
  );
}
