import type { components, paths } from './generated/schema.js';

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

/** Every operation by name, e.g. `"POST /v1/listings"`. */
type OperationMap = {
  [
    P in keyof paths as {
      [M in Method]: paths[P] extends Record<M, { responses: unknown }>
        ? `${Uppercase<M>} ${P & string}`
        : never;
    }[Method]
  ]: paths[P];
};
export type OperationName = keyof OperationMap;

type OperationOf<N extends OperationName> = N extends `${infer M} ${string}`
  ? OperationMap[N][Lowercase<M> & keyof OperationMap[N]]
  : never;

type Json<T> = T extends { content: { 'application/json': infer Body } } ? Body : undefined;

/** Body of a successful response; undefined for 204. */
export type ResponseOf<N extends OperationName> =
  OperationOf<N> extends { responses: infer R }
    ? { [S in keyof R & (200 | 201 | 202 | 204)]: Json<R[S]> }[keyof R & (200 | 201 | 202 | 204)]
    : never;

type PathOf<N extends OperationName> =
  OperationOf<N> extends { parameters: { path: infer P } } ? { path: P } : { path?: never };
type QueryOf<N extends OperationName> =
  OperationOf<N> extends { parameters: { query?: infer Q } }
    ? [Q] extends [undefined]
      ? { query?: never }
      : { query?: Q }
    : { query?: never };
type BodyOf<N extends OperationName> =
  OperationOf<N> extends { requestBody: infer B } ? { body: Json<B> } : { body?: never };

export interface CallOptions {
  /** Cancels the request and its retries. */
  signal?: AbortSignal;
  /**
   * For operations that create something. Default: a new key for each call, the
   * same for its retries. Pass your own to continue after the app was closed.
   */
  idempotencyKey?: string;
  /** `false`: send no access token. */
  auth?: boolean;
}

export type RequestOptions<N extends OperationName> = PathOf<N> &
  QueryOf<N> &
  BodyOf<N> &
  CallOptions;

/** Options may be left out when nothing in them is required. */
export type RequestArguments<N extends OperationName> =
  Partial<RequestOptions<N>> extends RequestOptions<N>
    ? [options?: RequestOptions<N>]
    : [options: RequestOptions<N>];

/** The API's named types, e.g. `Schemas['Listing']`. */
export type Schemas = components['schemas'];
