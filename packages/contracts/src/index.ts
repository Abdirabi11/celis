/** Version segment of the public REST API (blueprint §3.2). */
export const API_VERSION = 'v1';

export type ApiVersion = typeof API_VERSION;

export * from './account.js';
export * from './auth.js';
export * from './catalog/attribute-schema.js';
export * from './catalog/attribute-validator.js';
export * from './catalog/categories.js';
export * from './catalog/locations.js';
export * from './consent.js';
export * from './email.js';
export * from './errors.js';
export * from './health.js';
export * from './http.js';
export * from './phone/phone.js';
export * from './phone/somali-prefixes.data.js';
export * from './media.js';
export * from './listings/contact-info.js';
export * from './listings/listings.js';
