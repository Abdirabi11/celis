import { EmailLinkForm } from '@/components/email-link-form';
import { getMessages } from '@/server/messages';

export default async function EmailLinkPage() {
  const { signIn } = await getMessages();
  return (
    <>
      <h1 className="text-xl font-semibold">{signIn.linkTitle}</h1>
      <EmailLinkForm />
    </>
  );
}
