import { RevealContactBodySchema } from '@celis/contracts';
import { formatPhone } from '@celis/contracts/phone';

import type { RevealedContact } from '@/components/listing/contact';
import { idOf, userPost } from '@/server/route';
import type { WithId } from '@/server/route';

export const POST = userPost(
  RevealContactBodySchema,
  async (api, body, context: WithId): Promise<RevealedContact> => {
    const { phone, whatsappUrl } = await api.request('POST /v1/listings/{id}/contact', {
      path: { id: await idOf(context) },
      body,
    });
    return { phone, phoneText: formatPhone(phone), whatsappUrl };
  },
);
