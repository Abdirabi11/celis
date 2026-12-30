import Link from 'next/link';

import { Notice } from '@/components/notice';
import { Button } from '@/components/ui/button';
import { getMessages } from '@/server/messages';

/** Shown by the proxy, with status 403, in place of a page the role may not open. */
export default async function ForbiddenPage() {
  const { errors, common } = await getMessages();
  return (
    <Notice title={errors.forbiddenTitle} text={errors.forbiddenText}>
      <Button asChild>
        <Link href="/">{common.toDashboard}</Link>
      </Button>
    </Notice>
  );
}
