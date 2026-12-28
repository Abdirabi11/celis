import { randomUUID } from 'node:crypto';

import { stdSerializers } from 'pino';

import { DEVICE_ID_HEADER, DeviceIdSchema, REQUEST_ID_HEADER } from '@celis/contracts';

import { maskDeep, maskSensitiveText, REDACT_PATHS, REDACTED, sanitizeUrl } from './redact.js';

import type { AppConfig } from '../../config/env.js';
import type { Params } from 'nestjs-pino';
import type { IncomingMessage } from 'node:http';
import type { DestinationStream, LoggerOptions } from 'pino';
import type { Options as PinoHttpOptions } from 'pino-http';

/** Paths that are polled constantly and would drown the logs. */
const QUIET_PATHS = new Set(['/health/live', '/health/ready']);

function headerValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** pino's error serializer, with phone numbers masked in the message, stack and properties. */
function serializeError(error: Error): unknown {
  return maskDeep(stdSerializers.err(error));
}

/** Base pino options shared by the HTTP logger and any standalone logger (workers, scripts). */
export function basePinoOptions(config: Pick<AppConfig, 'logLevel'>): LoggerOptions {
  return {
    level: config.logLevel,
    redact: { paths: REDACT_PATHS, censor: REDACTED },
    hooks: {
      // Mask phone numbers in every message string, wherever it came from.
      logMethod(args, method) {
        const masked = args.map((arg: unknown) =>
          typeof arg === 'string' ? maskSensitiveText(arg) : arg,
        ) as Parameters<typeof method>;
        method.apply(this, masked);
      },
    },
    serializers: { err: serializeError },
  };
}

/**
 * nestjs-pino / pino-http configuration: request IDs, redaction, compact req/res logs.
 * `destination` replaces stdout (tests capture logs to assert nothing sensitive leaks).
 */
export function buildLoggerParams(config: AppConfig, destination?: DestinationStream): Params {
  const pinoHttp: PinoHttpOptions = {
    ...basePinoOptions(config),
    // Fastify's genReqId (see app.factory.ts) has already validated or generated
    // the ID and written it back to this header, so both loggers agree.
    genReqId: (req) => headerValue(req.headers[REQUEST_ID_HEADER]) ?? randomUUID(),
    customProps: (req) => {
      // Only log well-formed IDs: the header is untrusted input.
      const deviceId = headerValue(req.headers[DEVICE_ID_HEADER]);
      return deviceId && DeviceIdSchema.safeParse(deviceId).success ? { deviceId } : {};
    },
    customLogLevel: (_req, res, err) => {
      if (err || res.statusCode >= 500) return 'error';
      if (res.statusCode >= 400) return 'warn';
      return 'info';
    },
    autoLogging: {
      // Middleware sees a mount-relative req.url; originalUrl is the full path.
      ignore: (req) => {
        const url =
          (req as IncomingMessage & { originalUrl?: string }).originalUrl ?? req.url ?? '';
        return QUIET_PATHS.has(url.split('?')[0] ?? '');
      },
    },
    serializers: {
      err: serializeError,
      // Log only what is useful: no raw headers, no bodies.
      req: (req: {
        id: string;
        method: string;
        url: string;
        headers: Record<string, string | undefined>;
        remoteAddress?: string;
      }) => ({
        id: req.id,
        method: req.method,
        url: sanitizeUrl(req.url),
        userAgent: req.headers['user-agent'],
        remoteAddress: req.remoteAddress,
      }),
      res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
    },
  };

  if (destination) return { pinoHttp: [pinoHttp, destination] };

  if (config.env === 'development') {
    pinoHttp.transport = {
      target: 'pino-pretty',
      options: { singleLine: true, translateTime: 'SYS:HH:MM:ss.l', ignore: 'pid,hostname' },
    };
  }

  return { pinoHttp };
}
