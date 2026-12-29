import { Injectable, Logger } from '@nestjs/common';

import { ERROR_CODES } from '@celis/contracts';
import type { Contact, RevealContactBody } from '@celis/contracts';
import { safetyTips, whatsappUrl } from '@celis/i18n';

import { AppError } from '../../common/errors/app-error.js';
import {
  consumeRateLimits,
  RATE_LIMIT_POLICIES,
  RateLimitStore,
} from '../../common/rate-limit/index.js';
import { InjectConfig } from '../../config/config.module.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { IdentityService } from '../auth/index.js';
import { BlocksService } from '../blocks/index.js';
import { ListingQueriesService } from '../listings/index.js';
import { DeviceRegistry } from '../trust/index.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';
import type { AppConfig } from '../../config/env.js';

/** Gives a buyer the seller's number (blueprint §4.5 "Phone number privacy"). */
@Injectable()
export class ContactsService {
  private readonly logger = new Logger('Contacts');

  constructor(
    private readonly prisma: PrismaService,
    private readonly listings: ListingQueriesService,
    private readonly identities: IdentityService,
    private readonly blocks: BlocksService,
    private readonly devices: DeviceRegistry,
    private readonly rateLimits: RateLimitStore,
    @InjectConfig() private readonly config: AppConfig,
  ) {}

  async reveal(
    buyer: AuthenticatedUser,
    listingId: string,
    { channel, locale }: RevealContactBody,
    deviceId: string | undefined,
  ): Promise<{ contact: Contact; headers: Record<string, string> }> {
    // Not found also when the seller blocked the buyer.
    const listing = await this.listings.findForBuyer(listingId, buyer.id);
    if (listing.sellerId === buyer.id) {
      throw new AppError(ERROR_CODES.SELF_ACTION_NOT_ALLOWED, 'This is your own listing');
    }
    if ((await this.identities.contacts(buyer.id)).phone === null) {
      throw new AppError(
        ERROR_CODES.PHONE_REQUIRED,
        'Verify your phone number before you contact sellers',
      );
    }
    if (await this.blocks.hasBlocked(buyer.id, listing.sellerId)) {
      throw new AppError(ERROR_CODES.USER_BLOCKED, 'You blocked this seller. Unblock them first');
    }
    if (listing.status !== 'active') {
      throw new AppError(ERROR_CODES.LISTING_STATE_INVALID, 'This listing is no longer available', {
        details: { status: listing.status },
      });
    }
    const { call, whatsapp } = listing.contactPrefs;
    const { phone } = await this.identities.contacts(listing.sellerId);
    if (phone === null || !{ call, whatsapp }[channel]) {
      const available =
        phone === null ? [] : [...(call ? ['call'] : []), ...(whatsapp ? ['whatsapp'] : [])];
      throw new AppError(ERROR_CODES.CONTACT_UNAVAILABLE, 'The seller does not use this channel', {
        details: { available },
      });
    }
    // Counted last, so attempts that fail cost nothing.
    const headers = await this.countReveal(buyer);

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.contactEvent.create({ data: { listingId, buyerId: buyer.id, channel } });
      if (deviceId !== undefined) await this.devices.record(tx, deviceId, buyer.id, now);
    });
    const language = locale ?? (await this.localeOf(buyer.id));
    const url = `${this.config.webBaseUrl}/listings/${listingId}`;
    return {
      headers,
      contact: {
        channel,
        phone,
        whatsappUrl: whatsapp ? whatsappUrl(phone, language, { title: listing.title, url }) : null,
        safetyTips: safetyTips(language),
      },
    };
  }

  /** §4.4. Without Redis nobody gets numbers: better than handing them out without limit. */
  private countReveal(buyer: AuthenticatedUser): Promise<Record<string, string>> {
    const { bucket, windowSec, limit } = RATE_LIMIT_POLICIES.contactReveal;
    return consumeRateLimits(
      this.rateLimits,
      [
        {
          key: `rl:${bucket}:user:${buyer.id}:${String(windowSec)}`,
          limit: limit[buyer.trustTier],
          windowMs: windowSec * 1000,
        },
      ],
      { failClosed: true, buckets: [bucket], logger: this.logger },
    );
  }

  private async localeOf(userId: string) {
    const { locale } = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { locale: true },
    });
    return locale;
  }
}
