import { LEGAL_VERSIONS } from '@celis/contracts';

import { FormMessages } from '@/components/form-messages';
import { EmailLinkForm } from '@/components/login/email-link-form';
import { Card, Narrow } from '@/components/ui';

import type { Metadata } from 'next';

export const metadata: Metadata = { robots: { index: false }, referrer: 'no-referrer' };

/** Opened by the link in the email (MAGIC_LINK_URL of the API, without a language). */
export default function EmailLinkPage() {
  return (
    <Narrow>
      <Card>
        <FormMessages sections={['login', 'consent']}>
          <EmailLinkForm versions={LEGAL_VERSIONS} />
        </FormMessages>
      </Card>
    </Narrow>
  );
}
