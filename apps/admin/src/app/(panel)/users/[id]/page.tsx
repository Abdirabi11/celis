import { notFound } from 'next/navigation';
import { z } from 'zod';

import { ApiError } from '@celis/api-client';

import { UserActions } from '@/components/moderation/user-actions';
import { UserProfile } from '@/components/moderation/user-profile';
import { getMessages } from '@/server/messages';
import { callApi, openSection } from '@/server/staff';

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const { user: me } = await openSection('/users');
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { review } = await getMessages();
  const user = await callApi('GET /v1/admin/users/{id}', { path: { id } }).catch(
    (error: unknown) => {
      if (error instanceof ApiError && error.status === 404) notFound();
      throw error;
    },
  );
  return (
    <>
      <h1 className="mb-3 text-2xl font-semibold">
        <bdi>{user.displayName ?? review.noName}</bdi>
      </h1>
      <div className="mb-6">
        <UserActions key={id} user={user} me={{ id: me.id, role: me.role }} />
      </div>
      <UserProfile user={user} />
    </>
  );
}
