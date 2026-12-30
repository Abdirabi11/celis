import { ResumeSession } from '@/components/resume-session';
import { SignInForm } from '@/components/sign-in-form';
import { safeNextPath } from '@/lib/next-path';
import { getMessages } from '@/server/messages';

export default async function SignInPage({ searchParams }: PageProps<'/login'>) {
  const { signIn } = await getMessages();
  const { next, reason } = await searchParams;
  const nextPath = safeNextPath(next);
  const notice = reason === 'idle' ? signIn.idle : reason === 'expired' ? signIn.expired : null;
  return (
    <>
      <h1 className="text-xl font-semibold">{signIn.title}</h1>
      {notice ? (
        <p role="status" className="rounded-md bg-accent p-3 text-sm text-accent-foreground">
          {notice}
        </p>
      ) : (
        <ResumeSession next={nextPath} />
      )}
      <SignInForm next={nextPath} />
    </>
  );
}
