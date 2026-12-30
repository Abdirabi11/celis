import Link from 'next/link';

import { Notice } from '@/components/notice';
import { Button } from '@/components/ui/button';
import { getMessages } from '@/server/messages';

export default async function NotFound() {
  const { errors, common } = await getMessages();
  return (
    <main>
      <Notice title={errors.notFoundTitle} text={errors.notFoundText}>
        <Button asChild>
          <Link href="/">{common.toDashboard}</Link>
        </Button>
      </Notice>
    </main>
  );
}
