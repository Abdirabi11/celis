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
export * from './phone/phone-input.js';
export * from './phone/somali-prefixes.data.js';
export * from './media.js';
export * from './listings/contact-info.js';
export * from './listings/listings.js';
export * from './listings/review-sla.js';
export * from './listings/search.js';
export * from './listings/seller.js';
export * from './listings/sitemap.js';
export * from './engagement.js';
export * from './safety.js';
export * from './moderation.js';
export * from './notifications.js';
export * from './admin.js';
export * from './admin-catalog.js';
export * from './admin-metrics.js';
export * from './audit.js';
