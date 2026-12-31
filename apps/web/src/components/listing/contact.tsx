'use client';

import { MessageCircleIcon, PhoneIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Dialog } from '@/components/dialog';
import { Button, buttonClass, FormError } from '@/components/ui';
import { goTo, postAsUser, PostError } from '@/lib/post';
import { useSubmit } from '@/lib/use-submit';

export type Channel = 'call' | 'whatsapp';

/** The answer of our route handler. */
export interface RevealedContact {
  /** E.164 */
  phone: string;
  /** The same for people to read. */
  phoneText: string;
  whatsappUrl: string | null;
}

/** Until the tab is closed: the tips come before the first number. */
const TIPS_SEEN = 'celis_tips_seen';
const HOUR_SEC = 3600;

function haveSeenTips(): boolean {
  try {
    return sessionStorage.getItem(TIPS_SEEN) !== null;
  } catch {
    return false; // Storage is switched off: show them again.
  }
}
function rememberTips(): void {
  try {
    sessionStorage.setItem(TIPS_SEEN, '1');
  } catch {
    // See above.
  }
}

/** "Show phone" and "WhatsApp" (blueprint §4.5). Visitors sign in first. */
export function Contact({
  listingId,
  channels,
  isSignedIn,
  loginHref,
  tips,
}: {
  listingId: string;
  /** What the seller allows. */
  channels: Channel[];
  isSignedIn: boolean;
  /** Leads back to this page. */
  loginHref: string;
  tips: string[];
}) {
  const t = useTranslations('actions');
  const [phone, setPhone] = useState<RevealedContact | null>(null);
  const [chatUrl, setChatUrl] = useState<string | null>(null);
  /** What to go on with after the tips. */
  const [waiting, setWaiting] = useState<Channel | null>(null);
  const { submit, isPending, error } = useSubmit();

  const reveal = (channel: Channel) => {
    submit(async () => {
      const contact = await request(listingId, channel, loginHref);
      if (channel === 'call') setPhone(contact);
      else if (contact.whatsappUrl) {
        setChatUrl(contact.whatsappUrl);
        goTo(contact.whatsappUrl);
      }
    });
  };
  const start = (channel: Channel) => {
    if (haveSeenTips()) reveal(channel);
    else setWaiting(channel);
  };

  const button = (channel: Channel) => {
    const Icon = channel === 'call' ? PhoneIcon : MessageCircleIcon;
    const label = (
      <>
        <Icon aria-hidden className="size-5" />
        {t(channel)}
      </>
    );
    const className = 'w-full';
    // A link: works before any script, and without.
    return isSignedIn ? (
      <Button
        key={channel}
        variant={channel === 'call' ? 'primary' : 'outline'}
        className={className}
        disabled={isPending}
        onClick={() => {
          start(channel);
        }}
      >
        {label}
      </Button>
    ) : (
      <a
        key={channel}
        href={loginHref}
        rel="nofollow"
        className={buttonClass(channel === 'call' ? 'primary' : 'outline', className)}
      >
        {label}
      </a>
    );
  };

  return (
    <div className="space-y-2">
      <div className="space-y-2" aria-live="polite">
        {channels.map((channel) => {
          if (channel === 'call' && phone) {
            return (
              <a
                key={channel}
                href={`tel:${phone.phone}`}
                aria-label={`${t('number')}: ${phone.phoneText}`}
                className={buttonClass('primary', 'w-full')}
              >
                <PhoneIcon aria-hidden className="size-5" />
                <bdi dir="ltr">{phone.phoneText}</bdi>
              </a>
            );
          }
          if (channel === 'whatsapp' && chatUrl !== null) {
            return (
              <a key={channel} href={chatUrl} className={buttonClass('outline', 'w-full')}>
                <MessageCircleIcon aria-hidden className="size-5" />
                {t('openWhatsapp')}
              </a>
            );
          }
          return button(channel);
        })}
      </div>
      <FormError text={error} />
      <Dialog
        isOpen={waiting !== null}
        onClose={() => {
          setWaiting(null);
        }}
        title={t('tipsTitle')}
        closeLabel={t('close')}
      >
        <ul className="list-disc space-y-2 ps-5">
          {tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
        <Button
          className="mt-5 w-full"
          onClick={() => {
            rememberTips();
            setWaiting(null);
            if (waiting) reveal(waiting);
          }}
        >
          {t('tipsAccept')}
        </Button>
      </Dialog>
    </div>
  );
}

async function request(listingId: string, channel: Channel, loginHref: string) {
  try {
    const path = `/api/account/listings/${listingId}/contact` as const;
    return (await postAsUser(path, { channel }, loginHref)) as RevealedContact;
  } catch (error) {
    // Not "wait a little": the numbers of a whole day are used up.
    if (error instanceof PostError && (error.retryAfterSec ?? 0) > HOUR_SEC) {
      throw new PostError('CONTACT_LIMIT', error.retryAfterSec);
    }
    throw error;
  }
}
