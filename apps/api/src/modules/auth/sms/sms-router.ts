import type { Operator } from '@celis/contracts';

import { SmsSendError } from './sms-provider.js';

import type { OtpProvider, SmsMeta, SmsProviderName, SmsSendResult } from './sms-provider.js';

/**
 * Provider order per destination operator (blueprint §2.5): the operator's own
 * gateway first (cheapest, best delivery), then the aggregator, then the other
 * local gateway. Hormuud's API reaches other Somali networks, so it leads for
 * them; Telesom is last because it mainly serves Somaliland.
 */
export const SMS_ROUTES: Record<Operator | 'international', readonly SmsProviderName[]> = {
  hormuud: ['hormuud', 'aggregator', 'telesom'],
  telesom: ['telesom', 'aggregator', 'hormuud'],
  somtel: ['hormuud', 'aggregator', 'telesom'],
  golis: ['hormuud', 'aggregator', 'telesom'],
  somnet: ['hormuud', 'aggregator', 'telesom'],
  nationlink: ['hormuud', 'aggregator', 'telesom'],
  other: ['hormuud', 'aggregator', 'telesom'],
  international: ['aggregator'],
};

export interface SmsAttempt {
  provider: SmsProviderName;
  /** Safe to log: no number, no message text. */
  error: string;
}

export interface RoutedSmsResult extends SmsSendResult {
  provider: SmsProviderName;
  /** Providers that failed before this one succeeded. */
  failedAttempts: SmsAttempt[];
}

/** Every eligible provider failed. */
export class SmsDeliveryError extends Error {
  constructor(readonly attempts: SmsAttempt[]) {
    super(
      attempts.length === 0
        ? 'No SMS provider is configured for this destination'
        : `All SMS providers failed: ${attempts.map((a) => `${a.provider} (${a.error})`).join(', ')}`,
    );
    this.name = 'SmsDeliveryError';
  }
}

export interface SmsRouterOptions {
  timeoutMs: number;
  /**
   * Dev/test: when the console provider is present it receives every message
   * and no real provider is called.
   */
  console?: OtpProvider | undefined;
}

/**
 * Chooses providers by operator, falls back on error or timeout, and reports
 * which provider sent the message. Only configured providers take part.
 */
export class SmsRouter {
  private readonly byName: Map<SmsProviderName, OtpProvider>;

  constructor(
    providers: readonly OtpProvider[],
    private readonly options: SmsRouterOptions,
  ) {
    this.byName = new Map(providers.map((provider) => [provider.name, provider]));
  }

  /** Provider names that are configured and enabled. */
  get enabledProviders(): SmsProviderName[] {
    if (this.options.console) return ['console'];
    return [...this.byName.keys()];
  }

  provider(name: SmsProviderName): OtpProvider | undefined {
    if (name === 'console') return this.options.console;
    return this.byName.get(name);
  }

  /** The providers to try for an operator, in order. */
  routeFor(operator: Operator | 'international'): OtpProvider[] {
    if (this.options.console) return [this.options.console];
    return SMS_ROUTES[operator].flatMap((name) => {
      const provider = this.byName.get(name);
      return provider ? [provider] : [];
    });
  }

  async send(to: string, message: string, meta: Omit<SmsMeta, 'signal'>): Promise<RoutedSmsResult> {
    const route = this.routeFor(meta.operator);
    const failedAttempts: SmsAttempt[] = [];
    for (const provider of route) {
      try {
        const result = await this.sendWithTimeout(provider, to, message, meta);
        return { ...result, provider: provider.name, failedAttempts };
      } catch (error) {
        failedAttempts.push({ provider: provider.name, error: describe(error) });
      }
    }
    throw new SmsDeliveryError(failedAttempts);
  }

  private async sendWithTimeout(
    provider: OtpProvider,
    to: string,
    message: string,
    meta: Omit<SmsMeta, 'signal'>,
  ): Promise<SmsSendResult> {
    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(
          new SmsSendError(provider.name, `timed out after ${String(this.options.timeoutMs)} ms`),
        );
      }, this.options.timeoutMs);
    });
    try {
      // Race as well as abort: an adapter that ignores the signal still cannot stall a login.
      return await Promise.race([
        provider.send(to, message, { ...meta, signal: controller.signal }),
        timeout,
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
}

function describe(error: unknown): string {
  if (error instanceof SmsSendError) return error.message.replace(/^\w+: /, '');
  // Unknown errors may carry provider responses: keep only the class name.
  return error instanceof Error ? error.name : 'unknown error';
}
