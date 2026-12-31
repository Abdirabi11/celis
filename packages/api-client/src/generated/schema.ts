// Generated from apps/api/openapi.json by `pnpm --filter @celis/api-client generate`.
export interface paths {
  '/health/live': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Liveness: the process is up (no dependency checks) */
    get: operations['HealthController_live'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/health/ready': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Readiness: database, Redis, Meilisearch and object storage */
    get: operations['HealthController_ready'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/auth/otp/request': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Send a 6-digit login code by SMS
     * @description Same 202 response whether or not the number has an account. Limits: 1/60 s, 5/hour, 10/day per number and per device, plus a per-IP ceiling.
     */
    post: operations['AuthController_requestOtp'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/auth/otp/verify': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Exchange the code for tokens; creates the account on first login */
    post: operations['AuthController_verifyOtp'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/auth/email/magic-link': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Email a sign-in link (single use, 15 minutes)
     * @description Same 202 response whether or not the address has an account. Limits: 1/60 s, 5/hour, 10/day per address and per device, plus a per-IP ceiling. The link opens MAGIC_LINK_URL (ADMIN_MAGIC_LINK_URL for `app: admin`) with `#token=…&purpose=login`.
     */
    post: operations['AuthController_requestMagicLink'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/auth/email/verify': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Exchange an email link for tokens; creates the account on first login */
    post: operations['AuthController_verifyMagicLink'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/auth/refresh': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Rotate the refresh token
     * @description Each refresh token works once. Presenting a used token revokes every session of that login (reuse detection).
     */
    post: operations['AuthController_refresh'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/auth/logout': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Sign out on this device (revokes this login’s refresh tokens) */
    post: operations['AuthController_logout'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/auth/logout-all': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Sign out on every device */
    post: operations['AuthController_logoutAll'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/me/identities/phone/request': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Send a code to a phone number to add it to this account */
    post: operations['IdentityController_requestPhone'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/me/identities/phone/verify': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Confirm the code and add the phone number */
    post: operations['IdentityController_verifyPhone'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/me/identities/email/request': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Email a link that adds the address to this account
     * @description The link opens MAGIC_LINK_URL with `#token=…&purpose=link`.
     */
    post: operations['IdentityController_requestEmail'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/me/identities/email/verify': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Confirm the emailed link and add the address
     * @description Must be called by the account that asked for the link.
     */
    post: operations['IdentityController_verifyEmail'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/2fa/setup': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Get a secret for an authenticator app. Then confirm it with verify */
    post: operations['TwoFactorController_setup'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/2fa/verify': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Enter a code: opens the admin API for this login for 12 hours
     * @description The first correct code also finishes the setup. Each code works once.
     */
    post: operations['TwoFactorController_verify'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/2fa/disable': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Remove the authenticator app. Signs you out on every device */
    post: operations['TwoFactorController_disable'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/me': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** The signed-in user: profile, masked identities, badges, consent */
    get: operations['MeController_get'];
    put?: never;
    post?: never;
    /**
     * Delete the account
     * @description Immediate and final. Removes identities and personal data, ends every session, removes the listings and queues photos for deletion.
     */
    delete: operations['MeController_remove'];
    options?: never;
    head?: never;
    /** Change display name, language, default city or avatar */
    patch: operations['MeController_update'];
    trace?: never;
  };
  '/v1/me/export': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Download your own data as JSON (5 per day) */
    get: operations['MeController_export'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/me/sessions': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Devices signed in to this account */
    get: operations['MeController_listSessions'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/me/sessions/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Sign out one device (the current one too) */
    delete: operations['MeController_revokeSession'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/categories': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * The category tree, with the attributes of each category
     * @description Listings go into leaf categories. Cacheable: send the ETag back in If-None-Match to get 304. A missing or unsupported locale means Somali.
     */
    get: operations['CategoriesController_list'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/locations': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Regions, their cities and districts
     * @description Launch cities come first. Cacheable: send the ETag back in If-None-Match to get 304. A missing or unsupported locale means Somali.
     */
    get: operations['LocationsController_list'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/media/upload-url': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Get a URL to upload one photo to
     * @description PUT the file to `uploadUrl` with exactly the given `headers`, then call complete. The URL works for 10 minutes and only for the announced size and type. If you already uploaded this file, `uploadUrl` is null and `mediaId` is the earlier upload. New files count towards the daily photo limit.
     */
    post: operations['MediaController_createUpload'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/media/{id}/complete': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Report that the upload is finished and start processing it */
    post: operations['MediaController_complete'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/media/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Status and variants of one of your uploads */
    get: operations['MediaController_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/listings': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Search and browse listings
     * @description Without parameters: the newest listings. For the next page, repeat the same parameters and add `nextCursor` as `cursor`. Signed-in users do not get listings of sellers who blocked them. Send the ETag back in If-None-Match to get 304.
     */
    get: operations['SearchController_list'];
    put?: never;
    /**
     * Create a draft
     * @description Repeating the request with the same Idempotency-Key returns the same draft. Phone numbers, links and emails are removed from the description; `owner.contactInfoRemoved` tells.
     */
    post: operations['ListingsController_create'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/listings/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * One listing
     * @description Public for active listings and for 7 days after a sale. The seller and staff also see the others. For listings that are gone for good, `error.details.gone` has the category and city.
     */
    get: operations['ListingsController_get'];
    put?: never;
    post?: never;
    /** Remove a listing */
    delete: operations['ListingsController_remove'];
    options?: never;
    head?: never;
    /**
     * Change a draft or an active listing
     * @description New texts, photos or a new category are checked again, so an active listing can change to `pending_review` or `rejected`: look at `status` in the response.
     */
    patch: operations['ListingsController_update'];
    trace?: never;
  };
  '/v1/listings/{id}/view': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Count a view
     * @description Send it when somebody looks at the listing. Counts each person once a day, and not the seller.
     */
    post: operations['ListingsController_view'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/listings/{id}/publish': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Publish a draft
     * @description The result is in `status`: `active`, `pending_review` or `rejected` (with `owner.rejectionReason`). Safe to repeat.
     */
    post: operations['ListingsController_publish'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/listings/{id}/mark-sold': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Mark as sold
     * @description Shown as sold for 7 more days. Safe to repeat.
     */
    post: operations['ListingsController_markSold'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/listings/{id}/renew': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Renew for another period
     * @description Free, up to 3 times, from 3 days before expiry until 60 days after it.
     */
    post: operations['ListingsController_renew'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/listings/{id}/bump': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Move up in the results
     * @description Free once per 7 days.
     */
    post: operations['ListingsController_bump'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/me/listings': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Your listings, newest first */
    get: operations['MyListingsController_list'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/users/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Public profile of a seller */
    get: operations['SellersController_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/users/{id}/listings': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** What a seller has online, newest first */
    get: operations['SellersController_listings'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/sitemap': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Cities and categories with listings, and the number of listing pages
     * @description For the sitemap of the website.
     */
    get: operations['SitemapController_overview'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/sitemap/listings': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * IDs of all listings online
     * @description For the sitemap of the website: 2000 per page, oldest first.
     */
    get: operations['SitemapController_listings'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/favorites/{listingId}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Add a listing to your favorites
     * @description Safe to repeat.
     */
    post: operations['FavoritesController_add'];
    /**
     * Remove a listing from your favorites
     * @description Safe to repeat.
     */
    delete: operations['FavoritesController_remove'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/me/favorites': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Your favorites, last added first
     * @description Active listings, and sold ones for 7 days. Others are left out.
     */
    get: operations['FavoritesController_list'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/saved-searches': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Your saved searches, newest first */
    get: operations['SavedSearchesController_list'];
    put?: never;
    /**
     * Save a search
     * @description Takes the filters of `GET /v1/listings`. Saving the same search again only updates `notify`. Alerts start in Phase 2.
     */
    post: operations['SavedSearchesController_create'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/saved-searches/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Delete a saved search */
    delete: operations['SavedSearchesController_remove'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/listings/{id}/contact': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Get the seller's phone number
     * @description For signed-in users with a verified phone number, a limited number of times a day. Show `safetyTips` before the call or chat starts.
     */
    post: operations['ContactsController_reveal'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/blocks/{userId}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Block a user
     * @description They no longer see your listings and cannot get your number. They are not told. Safe to repeat.
     */
    post: operations['BlocksController_block'];
    /**
     * Unblock a user
     * @description Safe to repeat.
     */
    delete: operations['BlocksController_unblock'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/reports': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Report a listing or a user
     * @description While your report is open, reporting the same thing again returns the first report.
     */
    post: operations['ReportsController_create'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/me/reports': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Your reports and what became of them, newest first */
    get: operations['ReportsController_list'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/me/notifications': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Notifications in the app, newest first, in the account’s language */
    get: operations['NotificationsController_list'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/me/notifications/read': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Mark notifications as read
     * @description Either `ids`, or `upTo`: that one and everything older.
     */
    post: operations['NotificationsController_read'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/me/push-tokens': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Turn on push for this device
     * @description Send the FCM registration token after each sign-in and whenever it changes. It replaces the earlier token of this device. Signing out stops push.
     */
    post: operations['NotificationsController_register'];
    /** Turn off push for this device */
    delete: operations['NotificationsController_unregister'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/me/notification-preferences': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Which notifications arrive where */
    get: operations['NotificationsController_preferences'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    /**
     * Change some of them
     * @description Notices about warnings, limits and bans (`locked`) cannot be turned off.
     */
    patch: operations['NotificationsController_updatePreferences'];
    trace?: never;
  };
  '/v1/admin/queue': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Open cases, oldest first */
    get: operations['ModerationAdminController_queue'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/cases/{id}/claim': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Reserve a case for 10 minutes. Repeat it to get more time */
    post: operations['ModerationAdminController_claim'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/cases/{id}/release': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Give a case back that you claimed. Safe to repeat */
    post: operations['ModerationAdminController_release'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/cases/{id}/close': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Close a case about a photo or a user without doing anything
     * @description Open reports about the user are dismissed. Listings and appeals need a decision.
     */
    post: operations['ModerationAdminController_close'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/listings/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * A listing with everything needed to decide about it
     * @description Its open case, banned terms in the text, usual prices, the seller, look-alikes and what happened before.
     */
    get: operations['ModerationAdminController_review'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/listings/{id}/decision': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Approve, reject or remove a listing
     * @description Closes its case, answers all open reports about it and tells the seller. `remove` gives a strike: the 2nd stops posting for 7 days, the 3rd bans the account. `approve` leaves a listing that is online as it is.
     */
    post: operations['ModerationAdminController_decide'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/reports': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Reports by users, oldest first */
    get: operations['ModerationAdminController_listReports'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/reports/groups': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Open reports by listing or person, with how reliable the reporters are */
    get: operations['ModerationAdminController_listReportGroups'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/reports/{id}/resolve': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Answer one report
     * @description `actioned` lowers the trust score of the reported person, once per case.
     */
    post: operations['ModerationAdminController_resolve'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/appeals/{id}/decision': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Decide an appeal of another moderator’s decision
     * @description `accept` undoes the decision, its strike and what followed from the strike.
     */
    post: operations['ModerationAdminController_decideAppeal'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/metrics/sla': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * How long listings wait for a decision
     * @description Counts the time between 08:00 and 23:00 in Mogadishu. Target: 30 minutes.
     */
    get: operations['ModerationAdminController_slaMetrics'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/users/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** History, listings, reports and linked accounts of a user */
    get: operations['AdminUsersController_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/users/{id}/limit': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Stop a user from posting, for some days or until it is lifted */
    post: operations['AdminUsersController_limit'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/users/{id}/suspend': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Sign a user out and hide their listings for some days */
    post: operations['AdminUsersController_suspend'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/users/{id}/ban': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Ban a user for good, with phone number and devices */
    post: operations['AdminUsersController_ban'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/users/{id}/unban': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Lift a ban, a suspension or a limit */
    post: operations['AdminUsersController_unban'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/users/{id}/badges': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Grant or revoke the pro seller badge. ID verification: Phase 2 */
    post: operations['AdminUsersController_setBadge'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/banned-terms': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Words that block a listing or send it to review */
    get: operations['BannedTermsController_list'];
    put?: never;
    /**
     * Add a term. It applies to the next listing
     * @description A `regex` may use letters, `[abc]`, `\d \s \w \p{L}`, `.`, groups `(a|b)`, `?`, `{n}` and `{n,m}`, and must not have too many variants.
     */
    post: operations['BannedTermsController_create'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/banned-terms/test': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Where the terms, or one that is not saved yet, are in a text */
    post: operations['BannedTermsController_test'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/banned-terms/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Delete a term */
    delete: operations['BannedTermsController_delete'];
    options?: never;
    head?: never;
    /** Change a term */
    patch: operations['BannedTermsController_update'];
    trace?: never;
  };
  '/v1/appeals': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Ask for a second look at a refused or removed listing, or a limit on your account
     * @description Another moderator reviews it. Each decision can be appealed once.
     */
    post: operations['AppealsController_create'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/metrics/dashboard': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Listings, moderation, reports and sign-in codes of the last days
     * @description Up to 5 minutes old: see `generatedAt`.
     */
    get: operations['InsightsController_metrics'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/audit-log': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Who did what, newest first */
    get: operations['InsightsController_audit'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/categories': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** All categories with their attributes, in every language */
    get: operations['CategoriesAdminController_list'];
    put?: never;
    /** Add a category, after its siblings */
    post: operations['CategoriesAdminController_create'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/categories/order': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Put the categories of one parent in a new order */
    post: operations['CategoriesAdminController_order'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/categories/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Delete a category that was never used */
    delete: operations['CategoriesAdminController_delete'];
    options?: never;
    head?: never;
    /**
     * Change, move, or switch a category on or off
     * @description Listings of a category that is switched off stay online until they expire.
     */
    patch: operations['CategoriesAdminController_update'];
    trace?: never;
  };
  '/v1/admin/categories/{id}/attributes': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Add a field to the posting form
     * @description Listings that are online stay valid without it, also when it is required.
     */
    post: operations['CategoriesAdminController_createAttribute'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/categories/{id}/attributes/order': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Put the fields of the posting form in a new order */
    post: operations['CategoriesAdminController_orderAttributes'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/attributes/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /**
     * Remove a field from the posting form
     * @description A required one, or one in use, needs `acknowledged=true`; the answer without it says what is affected. Listings keep their stored values.
     */
    delete: operations['CategoriesAdminController_deleteAttribute'];
    options?: never;
    head?: never;
    /**
     * Change a field
     * @description Key and type stay. Removing options that are in use needs `acknowledged`.
     */
    patch: operations['CategoriesAdminController_updateAttribute'];
    trace?: never;
  };
  '/v1/admin/locations': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** All regions, cities and districts, in every language */
    get: operations['LocationsAdminController_list'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/regions': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Add a region */
    post: operations['LocationsAdminController_createRegion'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/regions/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Delete a region that nobody uses */
    delete: operations['LocationsAdminController_deleteRegion'];
    options?: never;
    head?: never;
    /** Rename a region */
    patch: operations['LocationsAdminController_updateRegion'];
    trace?: never;
  };
  '/v1/admin/cities': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Add a city */
    post: operations['LocationsAdminController_createCity'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/cities/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Delete a city that nobody uses */
    delete: operations['LocationsAdminController_deleteCity'];
    options?: never;
    head?: never;
    /** Change a city, or open and close it for new listings */
    patch: operations['LocationsAdminController_updateCity'];
    trace?: never;
  };
  '/v1/admin/districts': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Add a district */
    post: operations['LocationsAdminController_createDistrict'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/admin/districts/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Delete a district that nobody uses */
    delete: operations['LocationsAdminController_deleteDistrict'];
    options?: never;
    head?: never;
    /** Change a district */
    patch: operations['LocationsAdminController_updateDistrict'];
    trace?: never;
  };
}
export type webhooks = Record<string, never>;
export interface components {
  schemas: {
    LivenessResponse: {
      /** @enum {string} */
      status: 'ok';
    };
    ReadinessResponse: {
      /** @enum {string} */
      status: 'ok' | 'error';
      checks: {
        database: {
          /** @enum {string} */
          status: 'up' | 'down';
          latencyMs: number;
          error?: string;
        };
        redis: {
          /** @enum {string} */
          status: 'up' | 'down';
          latencyMs: number;
          error?: string;
        };
        search: {
          /** @enum {string} */
          status: 'up' | 'down';
          latencyMs: number;
          error?: string;
        };
        storage: {
          /** @enum {string} */
          status: 'up' | 'down';
          latencyMs: number;
          error?: string;
        };
      };
    };
    OtpRequestBody: {
      phone: string;
      /**
       * @default so
       * @enum {string}
       */
      locale?: 'so' | 'en' | 'ar';
      /**
       * @default sms
       * @enum {string}
       */
      channel?: 'sms';
    };
    OtpRequestAccepted: {
      expiresInSec: number;
      resendAfterSec: number;
    };
    ErrorResponse: {
      error: {
        /** @enum {string} */
        code:
          | 'VALIDATION_FAILED'
          | 'BAD_REQUEST'
          | 'INVALID_DEVICE_ID'
          | 'UNAUTHENTICATED'
          | 'FORBIDDEN'
          | 'NOT_FOUND'
          | 'METHOD_NOT_ALLOWED'
          | 'CONFLICT'
          | 'PAYLOAD_TOO_LARGE'
          | 'UNSUPPORTED_MEDIA_TYPE'
          | 'RATE_LIMITED'
          | 'DEVICE_ID_REQUIRED'
          | 'PHONE_NOT_SUPPORTED'
          | 'OTP_INVALID'
          | 'OTP_EXPIRED'
          | 'OTP_ATTEMPTS_EXCEEDED'
          | 'OTP_DELIVERY_FAILED'
          | 'MAGIC_LINK_INVALID'
          | 'EMAIL_DELIVERY_FAILED'
          | 'CONSENT_REQUIRED'
          | 'IDENTITY_IN_USE'
          | 'IDENTITY_ALREADY_LINKED'
          | 'DISPLAY_NAME_NOT_ALLOWED'
          | 'MEDIA_NOT_UPLOADED'
          | 'MEDIA_SIZE_MISMATCH'
          | 'IDEMPOTENCY_KEY_REQUIRED'
          | 'IDEMPOTENCY_KEY_REUSED'
          | 'IDEMPOTENCY_IN_PROGRESS'
          | 'LISTING_STATE_INVALID'
          | 'DUPLICATE_LISTING'
          | 'LISTING_LIMIT_REACHED'
          | 'RENEWAL_LIMIT_REACHED'
          | 'BUMP_TOO_SOON'
          | 'PHONE_REQUIRED'
          | 'POSTING_RESTRICTED'
          | 'SELF_ACTION_NOT_ALLOWED'
          | 'USER_BLOCKED'
          | 'CONTACT_UNAVAILABLE'
          | 'SAVED_SEARCH_LIMIT_REACHED'
          | 'TWO_FACTOR_REQUIRED'
          | 'TWO_FACTOR_INVALID'
          | 'CASE_CLAIMED'
          | 'APPEAL_NEEDS_OTHER_REVIEWER'
          | 'APPEAL_NOT_POSSIBLE'
          | 'ATTRIBUTE_IN_USE'
          | 'ACCESS_TOKEN_EXPIRED'
          | 'REFRESH_TOKEN_INVALID'
          | 'ACCOUNT_SUSPENDED'
          | 'ACCOUNT_BANNED'
          | 'INTERNAL_ERROR'
          | 'SERVICE_UNAVAILABLE';
        message: string;
        details?: unknown;
        requestId: string;
      };
    };
    OtpVerifyBody: {
      phone: string;
      code: string;
      /** Format: uuid */
      deviceId: string;
      /** @enum {string} */
      platform: 'android' | 'ios' | 'web';
      appVersion?: string;
      consent?: components['schemas']['Consent'];
    };
    Consent: {
      termsVersion: string;
      privacyVersion: string;
    };
    OtpVerifyResponse: {
      accessToken: string;
      accessTokenExpiresIn: number;
      refreshToken: string;
      /** Format: date-time */
      refreshTokenExpiresAt: string;
      user: components['schemas']['AuthUser'];
      isNewUser: boolean;
    };
    AuthUser: {
      /** Format: uuid */
      id: string;
      displayName: string | null;
      /** @enum {string} */
      locale: 'so' | 'en' | 'ar';
      /** @enum {string} */
      role: 'user' | 'pro' | 'moderator' | 'senior_moderator' | 'admin';
      /** @enum {string} */
      status: 'active' | 'limited' | 'suspended' | 'banned' | 'deleted';
      /** @enum {string} */
      trustTier: 'new' | 'established' | 'pro';
      phone: string | null;
      email: string | null;
      /** Format: date-time */
      createdAt: string;
    };
    MagicLinkRequestBody: {
      email: string;
      /**
       * @default so
       * @enum {string}
       */
      locale?: 'so' | 'en' | 'ar';
      /**
       * @default web
       * @enum {string}
       */
      app?: 'web' | 'admin';
    };
    EmailVerifyBody: {
      token: string;
      /** Format: uuid */
      deviceId: string;
      /** @enum {string} */
      platform: 'android' | 'ios' | 'web';
      appVersion?: string;
      consent?: components['schemas']['Consent'];
    };
    RefreshBody: {
      refreshToken: string;
      /** Format: uuid */
      deviceId: string;
    };
    RefreshResponse: {
      accessToken: string;
      accessTokenExpiresIn: number;
      refreshToken: string;
      /** Format: date-time */
      refreshTokenExpiresAt: string;
      user: components['schemas']['AuthUser'];
    };
    LinkPhoneRequestBody: {
      phone: string;
    };
    LinkPhoneVerifyBody: {
      phone: string;
      code: string;
    };
    IdentityList: {
      identities: components['schemas']['MaskedIdentity'][];
    };
    MaskedIdentity: {
      /** Format: uuid */
      id: string;
      /** @enum {string} */
      type: 'phone' | 'email' | 'google' | 'apple';
      maskedValue: string;
      isPrimary: boolean;
      /** Format: date-time */
      verifiedAt: string | null;
    };
    LinkEmailRequestBody: {
      email: string;
    };
    LinkEmailVerifyBody: {
      token: string;
    };
    TwoFactorSetup: {
      secret: string;
      otpauthUrl: string;
    };
    TwoFactorCodeBody: {
      code: string;
    };
    TwoFactorSession: {
      accessToken: string;
      accessTokenExpiresIn: number;
      /** Format: date-time */
      verifiedUntil: string;
    };
    Me: {
      /** Format: uuid */
      id: string;
      displayName: string | null;
      /** @enum {string} */
      locale: 'so' | 'en' | 'ar';
      /** @enum {string} */
      role: 'user' | 'pro' | 'moderator' | 'senior_moderator' | 'admin';
      /** @enum {string} */
      status: 'active' | 'limited' | 'suspended' | 'banned' | 'deleted';
      /** @enum {string} */
      trustTier: 'new' | 'established' | 'pro';
      badges: ('phone_verified' | 'id_verified' | 'pro_seller')[];
      identities: components['schemas']['MaskedIdentity'][];
      defaultCity: {
        /** Format: uuid */
        id: string;
        slug: string;
        name: {
          so: string;
          en: string;
          ar: string;
        };
      } | null;
      /** Format: uuid */
      avatarMediaId: string | null;
      /** Format: uri */
      avatarUrl: string | null;
      consent: {
        termsVersion: string | null;
        privacyVersion: string | null;
        /** Format: date-time */
        acceptedAt: string | null;
        isCurrent: boolean;
      };
      /** Format: date-time */
      createdAt: string;
    };
    UpdateMeBody: {
      displayName?: string & string;
      /** @enum {string} */
      locale?: 'so' | 'en' | 'ar';
      /** Format: uuid */
      defaultCityId?: string | null;
      /** Format: uuid */
      avatarMediaId?: string | null;
    };
    AccountExport: {
      /** @enum {number} */
      formatVersion: 1;
      /** Format: date-time */
      exportedAt: string;
      profile: {
        [key: string]: unknown;
      };
      identities: {
        [key: string]: unknown;
      }[];
      verifications: {
        [key: string]: unknown;
      }[];
      sessions: {
        [key: string]: unknown;
      }[];
      listings: {
        [key: string]: unknown;
      }[];
      media: {
        [key: string]: unknown;
      }[];
      favorites: {
        [key: string]: unknown;
      }[];
      savedSearches: {
        [key: string]: unknown;
      }[];
      contactEvents: {
        [key: string]: unknown;
      }[];
      reportsFiled: {
        [key: string]: unknown;
      }[];
      appeals: {
        [key: string]: unknown;
      }[];
      strikes: {
        [key: string]: unknown;
      }[];
      blocks: {
        [key: string]: unknown;
      }[];
      notifications: {
        [key: string]: unknown;
      }[];
      notificationPreferences: {
        [key: string]: unknown;
      }[];
      pushDevices: {
        [key: string]: unknown;
      }[];
      securityLog: {
        [key: string]: unknown;
      }[];
    };
    SessionList: {
      sessions: components['schemas']['SessionInfo'][];
    };
    SessionInfo: {
      /** Format: uuid */
      id: string;
      /** @enum {string} */
      platform: 'android' | 'ios' | 'web';
      appVersion: string | null;
      ip: string | null;
      /** Format: date-time */
      signedInAt: string;
      /** Format: date-time */
      lastActiveAt: string;
      isCurrent: boolean;
    };
    CategoriesResponse: {
      /** @enum {string} */
      locale: 'so' | 'en' | 'ar';
      categories: components['schemas']['Category'][];
    };
    Category: {
      /** Format: uuid */
      id: string;
      slug: string;
      name: string;
      icon: string | null;
      sortOrder: number;
      maxPriceMinor: number | null;
      listingTtlDays: number;
      attributes: components['schemas']['CategoryAttribute'][];
      children: components['schemas']['Category'][];
    };
    CategoryAttribute:
      | {
          key: string;
          label: string;
          required: boolean;
          filterable: boolean;
          unit: string | null;
          sortOrder: number;
          /** @enum {string} */
          type: 'enum';
          options: {
            value: string;
            label: string;
          }[];
        }
      | {
          key: string;
          label: string;
          required: boolean;
          filterable: boolean;
          unit: string | null;
          sortOrder: number;
          /** @enum {string} */
          type: 'multi_enum';
          options: {
            value: string;
            label: string;
          }[];
        }
      | {
          key: string;
          label: string;
          required: boolean;
          filterable: boolean;
          unit: string | null;
          sortOrder: number;
          /** @enum {string} */
          type: 'int';
          validation: {
            min?: number;
            max?: number;
          };
        }
      | {
          key: string;
          label: string;
          required: boolean;
          filterable: boolean;
          unit: string | null;
          sortOrder: number;
          /** @enum {string} */
          type: 'decimal';
          validation: {
            min?: number;
            max?: number;
          };
        }
      | {
          key: string;
          label: string;
          required: boolean;
          filterable: boolean;
          unit: string | null;
          sortOrder: number;
          /** @enum {string} */
          type: 'bool';
          validation: {
            mustBe?: boolean;
          };
        }
      | {
          key: string;
          label: string;
          required: boolean;
          filterable: boolean;
          unit: string | null;
          sortOrder: number;
          /** @enum {string} */
          type: 'text';
          validation: {
            minLength?: number;
            maxLength?: number;
          };
        };
    LocationsResponse: {
      /** @enum {string} */
      locale: 'so' | 'en' | 'ar';
      regions: components['schemas']['Region'][];
    };
    Region: {
      /** Format: uuid */
      id: string;
      slug: string;
      countryCode: string;
      name: string;
      cities: components['schemas']['City'][];
    };
    City: {
      /** Format: uuid */
      id: string;
      slug: string;
      name: string;
      isLaunchCity: boolean;
      center: {
        lat: number;
        lng: number;
      } | null;
      districts: components['schemas']['District'][];
    };
    District: {
      /** Format: uuid */
      id: string;
      slug: string;
      name: string;
      center: {
        lat: number;
        lng: number;
      } | null;
    };
    UploadUrlBody: {
      /** @enum {string} */
      kind: 'listing' | 'avatar';
      /** @enum {string} */
      contentType: 'image/jpeg' | 'image/webp' | 'image/png' | 'image/heic';
      bytes: number;
      sha256: string;
    };
    UploadUrlResponse: {
      /** Format: uuid */
      mediaId: string;
      /** @enum {string} */
      status: 'uploading' | 'processing' | 'ready';
      /** Format: uri */
      uploadUrl: string | null;
      headers: {
        [key: string]: string;
      };
      /** Format: date-time */
      expiresAt: string | null;
    };
    Media: {
      /** Format: uuid */
      id: string;
      /** @enum {string} */
      kind: 'listing' | 'avatar';
      /** @enum {string} */
      status: 'uploading' | 'processing' | 'ready' | 'rejected';
      /** @enum {string|null} */
      rejectionReason:
        'not_an_image' | 'unreadable' | 'too_many_pixels' | 'checksum_mismatch' | 'unsafe' | null;
      width: number | null;
      height: number | null;
      blurhash: string | null;
      variants: components['schemas']['ImageVariants'] | null;
      /** Format: date-time */
      createdAt: string;
    };
    ImageVariants: {
      thumb: components['schemas']['ImageVariant'];
      card: components['schemas']['ImageVariant'];
      full: components['schemas']['ImageVariant'];
      fullAvif: components['schemas']['ImageVariant'];
    };
    ImageVariant: {
      /** Format: uri */
      url: string;
      w: number;
      h: number;
      bytes: number;
    };
    CreateListingBody: {
      /** Format: uuid */
      categoryId: string;
      title: string;
      description: string;
      priceMinor: number;
      /** @default false */
      isFree?: boolean;
      /** @default false */
      isNegotiable?: boolean;
      /** @enum {string} */
      condition: 'new' | 'like_new' | 'good' | 'fair' | 'for_parts';
      /** Format: uuid */
      cityId: string;
      /**
       * Format: uuid
       * @default null
       */
      districtId?: string | null;
      /** @default null */
      landmarkText?: string | null;
      /** @default {} */
      attributes?: {
        [key: string]: unknown;
      };
      /**
       * @default {
       *       "call": true,
       *       "whatsapp": true,
       *       "chat": false
       *     }
       */
      contactPrefs?: {
        call: boolean;
        whatsapp: boolean;
        /**
         * @default false
         * @enum {boolean}
         */
        chat?: false;
      };
      /** @default [] */
      mediaIds?: string[];
      /**
       * @default USD
       * @enum {string}
       */
      currency?: 'USD';
    };
    Listing: {
      /** Format: uuid */
      id: string;
      /** @enum {string} */
      status: 'draft' | 'pending_review' | 'active' | 'rejected' | 'sold' | 'expired' | 'removed';
      title: string;
      description: string;
      priceMinor: number;
      currency: string;
      isFree: boolean;
      isNegotiable: boolean;
      /** @enum {string} */
      condition: 'new' | 'like_new' | 'good' | 'fair' | 'for_parts';
      category: {
        /** Format: uuid */
        id: string;
        slug: string;
      };
      city: {
        /** Format: uuid */
        id: string;
        slug: string;
      };
      district: {
        /** Format: uuid */
        id: string;
        slug: string;
      } | null;
      landmarkText: string | null;
      attributes: {
        [key: string]: unknown;
      };
      contactPrefs: {
        call: boolean;
        whatsapp: boolean;
        chat: boolean;
      };
      photos: {
        /** Format: uuid */
        mediaId: string;
        blurhash: string | null;
        variants: components['schemas']['ImageVariants'];
      }[];
      seller: {
        /** Format: uuid */
        id: string;
        displayName: string | null;
        /** Format: uri */
        avatarUrl: string | null;
        /** Format: date-time */
        memberSince: string;
      };
      viewCount: number;
      favoriteCount: number;
      /** Format: date-time */
      publishedAt: string | null;
      /** Format: date-time */
      bumpedAt: string | null;
      /** Format: date-time */
      soldAt: string | null;
      /** Format: date-time */
      createdAt: string;
      /** Format: date-time */
      updatedAt: string;
      owner: {
        rejectionReason: string | null;
        contactInfoRemoved: boolean;
        /** Format: date-time */
        expiresAt: string | null;
        renewalsLeft: number;
        /** Format: date-time */
        nextBumpAt: string | null;
      } | null;
    };
    ListingDetail: {
      /** Format: uuid */
      id: string;
      /** @enum {string} */
      status: 'draft' | 'pending_review' | 'active' | 'rejected' | 'sold' | 'expired' | 'removed';
      title: string;
      description: string;
      priceMinor: number;
      currency: string;
      isFree: boolean;
      isNegotiable: boolean;
      /** @enum {string} */
      condition: 'new' | 'like_new' | 'good' | 'fair' | 'for_parts';
      category: {
        /** Format: uuid */
        id: string;
        slug: string;
      };
      city: {
        /** Format: uuid */
        id: string;
        slug: string;
      };
      district: {
        /** Format: uuid */
        id: string;
        slug: string;
      } | null;
      landmarkText: string | null;
      attributes: {
        [key: string]: unknown;
      };
      contactPrefs: {
        call: boolean;
        whatsapp: boolean;
        chat: boolean;
      };
      photos: {
        /** Format: uuid */
        mediaId: string;
        blurhash: string | null;
        variants: components['schemas']['ImageVariants'];
      }[];
      seller: components['schemas']['PublicProfile'];
      viewCount: number;
      favoriteCount: number;
      /** Format: date-time */
      publishedAt: string | null;
      /** Format: date-time */
      bumpedAt: string | null;
      /** Format: date-time */
      soldAt: string | null;
      /** Format: date-time */
      createdAt: string;
      /** Format: date-time */
      updatedAt: string;
      owner: {
        rejectionReason: string | null;
        contactInfoRemoved: boolean;
        /** Format: date-time */
        expiresAt: string | null;
        renewalsLeft: number;
        /** Format: date-time */
        nextBumpAt: string | null;
      } | null;
      viewer: {
        isFavorite: boolean;
        hasBlockedSeller: boolean;
      } | null;
    };
    PublicProfile: {
      /** Format: uuid */
      id: string;
      displayName: string | null;
      /** Format: uri */
      avatarUrl: string | null;
      /** Format: date-time */
      memberSince: string;
      badges: ('phone_verified' | 'id_verified' | 'pro_seller')[];
      activeListings: number;
    };
    UpdateListingBody: {
      /** Format: uuid */
      categoryId?: string;
      title?: string;
      description?: string;
      priceMinor?: number;
      isFree?: boolean;
      isNegotiable?: boolean;
      /** @enum {string} */
      condition?: 'new' | 'like_new' | 'good' | 'fair' | 'for_parts';
      /** Format: uuid */
      cityId?: string;
      /** Format: uuid */
      districtId?: string | null;
      landmarkText?: string | null;
      attributes?: {
        [key: string]: unknown;
      };
      contactPrefs?: {
        call: boolean;
        whatsapp: boolean;
        /**
         * @default false
         * @enum {boolean}
         */
        chat?: false;
      };
      mediaIds?: string[];
    };
    ListingPage: {
      listings: components['schemas']['Listing'][];
      /** Format: uuid */
      nextCursor: string | null;
    };
    SellerListings: {
      listings: components['schemas']['ListingCard'][];
      /** Format: uuid */
      nextCursor: string | null;
    };
    ListingCard: {
      /** Format: uuid */
      id: string;
      title: string;
      priceMinor: number;
      currency: string;
      city: string;
      district: string | null;
      /** Format: uri */
      image: string | null;
      blurhash: string | null;
      /** Format: date-time */
      publishedAt: string;
    };
    SearchListingsResponse: {
      listings: components['schemas']['ListingCard'][];
      nextCursor: string | null;
      total: number | null;
      facets: components['schemas']['SearchFacets'] | null;
      degraded: boolean;
    };
    SearchFacets: {
      categories: {
        /** Format: uuid */
        value: string;
        count: number;
      }[];
      cities: {
        /** Format: uuid */
        value: string;
        count: number;
      }[];
      districts: {
        /** Format: uuid */
        value: string;
        count: number;
      }[];
      conditions: {
        /** @enum {string} */
        value: 'new' | 'like_new' | 'good' | 'fair' | 'for_parts';
        count: number;
      }[];
      price: {
        min: number;
        max: number;
      } | null;
      attributes: {
        [key: string]: {
          value: string;
          count: number;
        }[];
      };
    };
    SitemapResponse: {
      listingPages: number;
      places: {
        city: string;
        category: string;
        /** Format: date-time */
        lastListedAt: string;
      }[];
    };
    SitemapListingsResponse: {
      listings: {
        /** Format: uuid */
        id: string;
        title: string;
        /** Format: date-time */
        updatedAt: string;
      }[];
    };
    FavoritesPage: {
      listings: components['schemas']['FavoriteCard'][];
      nextCursor: string | null;
    };
    FavoriteCard: {
      /** Format: uuid */
      id: string;
      title: string;
      priceMinor: number;
      currency: string;
      city: string;
      district: string | null;
      /** Format: uri */
      image: string | null;
      blurhash: string | null;
      /** Format: date-time */
      publishedAt: string;
      /** @enum {string} */
      status: 'active' | 'sold';
      /** Format: date-time */
      favoritedAt: string;
    };
    CreateSavedSearchBody: {
      query: {
        q?: string;
        category?: string;
        city?: string;
        district?: string;
        price_min?: number;
        price_max?: number;
        condition?: ('new' | 'like_new' | 'good' | 'fair' | 'for_parts')[];
        attrs?: {
          [key: string]: string[];
        };
        /** @enum {string} */
        sort?: 'newest' | 'price_asc' | 'price_desc' | 'relevance';
      };
      /** @default true */
      notify?: boolean;
    };
    SavedSearch: {
      /** Format: uuid */
      id: string;
      query: {
        q?: string;
        category?: string;
        city?: string;
        district?: string;
        price_min?: number;
        price_max?: number;
        condition?: ('new' | 'like_new' | 'good' | 'fair' | 'for_parts')[];
        attrs?: {
          [key: string]: string[];
        };
        /** @enum {string} */
        sort?: 'newest' | 'price_asc' | 'price_desc' | 'relevance';
      };
      notify: boolean;
      /** Format: date-time */
      createdAt: string;
    };
    SavedSearchList: {
      savedSearches: components['schemas']['SavedSearch'][];
    };
    RevealContactBody: {
      /** @enum {string} */
      channel: 'call' | 'whatsapp';
      /** @enum {string} */
      locale?: 'so' | 'en' | 'ar';
    };
    Contact: {
      /** @enum {string} */
      channel: 'call' | 'whatsapp';
      phone: string;
      /** Format: uri */
      whatsappUrl: string | null;
      safetyTips: {
        /** @enum {string} */
        id: 'meet_in_public' | 'inspect_first' | 'no_advance_payment' | 'never_share_pin';
        text: string;
      }[];
    };
    CreateReportBody: {
      /** @enum {string} */
      targetType: 'listing' | 'user';
      /** Format: uuid */
      targetId: string;
      /** @enum {string} */
      reason:
        'prohibited' | 'scam' | 'wrong_category' | 'duplicate' | 'offensive' | 'sold' | 'other';
      details?: string;
    };
    Report: {
      /** Format: uuid */
      id: string;
      /** @enum {string} */
      targetType: 'listing' | 'user';
      /** Format: uuid */
      targetId: string;
      /** @enum {string} */
      reason:
        'prohibited' | 'scam' | 'wrong_category' | 'duplicate' | 'offensive' | 'sold' | 'other';
      details: string | null;
      /** @enum {string} */
      status: 'open' | 'actioned' | 'dismissed';
      /** Format: date-time */
      createdAt: string;
      /** Format: date-time */
      handledAt: string | null;
    };
    ReportPage: {
      reports: components['schemas']['Report'][];
      /** Format: uuid */
      nextCursor: string | null;
    };
    NotificationPage: {
      notifications: components['schemas']['Notification'][];
      unreadCount: number;
      /** Format: uuid */
      nextCursor: string | null;
    };
    Notification: {
      /** Format: uuid */
      id: string;
      /** @enum {string} */
      type:
        | 'listing_approved'
        | 'listing_rejected'
        | 'listing_expiring'
        | 'listing_expired'
        | 'listing_auto_hidden'
        | 'report_resolved'
        | 'account_strike'
        | 'account_restricted'
        | 'account_banned'
        | 'account_restored'
        | 'appeal_decided'
        | 'welcome';
      title: string;
      body: string;
      link: {
        app: string;
        /** Format: uri */
        web: string;
      } | null;
      /** Format: date-time */
      readAt: string | null;
      /** Format: date-time */
      createdAt: string;
    };
    ReadNotificationsBody:
      | {
          ids: string[];
        }
      | {
          /** Format: uuid */
          upTo: string;
        };
    UnreadCount: {
      unreadCount: number;
    };
    RegisterPushTokenBody: {
      token: string;
    };
    NotificationPreferences: {
      preferences: {
        /** @enum {string} */
        type:
          | 'listing_approved'
          | 'listing_rejected'
          | 'listing_expiring'
          | 'listing_expired'
          | 'listing_auto_hidden'
          | 'report_resolved'
          | 'account_strike'
          | 'account_restricted'
          | 'account_banned'
          | 'account_restored'
          | 'appeal_decided'
          | 'welcome';
        /** @enum {string} */
        channel: 'in_app' | 'push' | 'sms' | 'email';
        enabled: boolean;
        locked: boolean;
      }[];
    };
    UpdateNotificationPreferencesBody: {
      preferences: {
        /** @enum {string} */
        type:
          | 'listing_approved'
          | 'listing_rejected'
          | 'listing_expiring'
          | 'listing_expired'
          | 'listing_auto_hidden'
          | 'report_resolved'
          | 'account_strike'
          | 'account_restricted'
          | 'account_banned'
          | 'account_restored'
          | 'appeal_decided'
          | 'welcome';
        /** @enum {string} */
        channel: 'in_app' | 'push' | 'sms' | 'email';
        enabled: boolean;
      }[];
    };
    ModerationQueue: {
      cases: components['schemas']['ModerationCase'][];
      /** Format: uuid */
      nextCursor: string | null;
      total: number;
    };
    ModerationCase: {
      /** Format: uuid */
      id: string;
      /** @enum {string} */
      targetType: 'listing' | 'user' | 'message' | 'media';
      /** Format: uuid */
      targetId: string;
      /** @enum {string} */
      source: 'auto' | 'report' | 'new_user' | 'keyword' | 'appeal' | 'staff';
      priority: number;
      details: {
        [key: string]: unknown;
      };
      /** Format: date-time */
      createdAt: string;
      claim: {
        /** Format: uuid */
        moderatorId: string;
        moderatorName: string | null;
        /** Format: date-time */
        until: string;
      } | null;
      listing: {
        /** Format: uuid */
        id: string;
        title: string;
        /** @enum {string} */
        status: 'draft' | 'pending_review' | 'active' | 'rejected' | 'sold' | 'expired' | 'removed';
        priceMinor: number;
        currency: string;
        /** Format: uuid */
        categoryId: string;
        /** Format: uuid */
        cityId: string;
        /** Format: uri */
        image: string | null;
      } | null;
      owner: {
        /** Format: uuid */
        id: string;
        displayName: string | null;
        /** @enum {string} */
        status: 'active' | 'limited' | 'suspended' | 'banned' | 'deleted';
        trustScore: number;
        strikes: number;
      } | null;
      appeal: {
        /** Format: uuid */
        id: string;
        message: string;
        isOwnDecision: boolean;
        decision: {
          action: string;
          reasonCode: string | null;
          /** Format: date-time */
          decidedAt: string;
        } | null;
      } | null;
    };
    CaseClaim: {
      /** Format: uuid */
      caseId: string;
      /** Format: date-time */
      until: string;
    };
    CloseCaseBody: {
      note: string;
    };
    ListingReview: {
      listing: components['schemas']['Listing'];
      case: components['schemas']['ModerationCase'] | null;
      terms: {
        field: string;
        start: number;
        end: number;
        pattern: string;
        /** @enum {string} */
        action: 'block' | 'review';
      }[];
      priceRange: {
        count: number;
        lowMinor: number;
        medianMinor: number;
        highMinor: number;
      } | null;
      seller: {
        /** Format: uuid */
        id: string;
        displayName: string | null;
        /** @enum {string} */
        status: 'active' | 'limited' | 'suspended' | 'banned' | 'deleted';
        trustScore: number;
        strikes: number;
        /** @enum {string} */
        role: 'user' | 'pro' | 'moderator' | 'senior_moderator' | 'admin';
        /** @enum {string} */
        locale: 'so' | 'en' | 'ar';
        /** @enum {string} */
        trustTier: 'new' | 'established' | 'pro';
        /** Format: date-time */
        createdAt: string;
        listingCounts: {
          [key: string]: number;
        };
        otherListings: {
          /** Format: uuid */
          id: string;
          title: string;
          /** @enum {string} */
          status:
            'draft' | 'pending_review' | 'active' | 'rejected' | 'sold' | 'expired' | 'removed';
          priceMinor: number;
          currency: string;
          /** Format: uri */
          image: string | null;
          /** Format: date-time */
          createdAt: string;
        }[];
        linkedAccounts: {
          /** Format: uuid */
          id: string;
          displayName: string | null;
          /** @enum {string} */
          status: 'active' | 'limited' | 'suspended' | 'banned' | 'deleted';
          trustScore: number;
          strikes: number;
          sharedDevices: number;
        }[];
      };
      matches: {
        listing: {
          /** Format: uuid */
          id: string;
          title: string;
          /** @enum {string} */
          status:
            'draft' | 'pending_review' | 'active' | 'rejected' | 'sold' | 'expired' | 'removed';
          priceMinor: number;
          currency: string;
          /** Format: uri */
          image: string | null;
        };
        seller: {
          /** Format: uuid */
          id: string;
          displayName: string | null;
          /** @enum {string} */
          status: 'active' | 'limited' | 'suspended' | 'banned' | 'deleted';
          trustScore: number;
          strikes: number;
        };
        isSameText: boolean;
        photos: {
          /** Format: uuid */
          mediaId: string;
          /** Format: uri */
          image: string;
          /** Format: uri */
          matchImage: string;
          distance: number;
        }[];
      }[];
      history: {
        /** Format: uuid */
        id: string;
        /** @enum {string} */
        kind: 'status' | 'action' | 'report';
        /** Format: date-time */
        at: string;
        actor: {
          /** Format: uuid */
          id: string;
          displayName: string | null;
          isSeller: boolean;
        } | null;
        event: string;
        /** @enum {string|null} */
        from:
          | 'draft'
          | 'pending_review'
          | 'active'
          | 'rejected'
          | 'sold'
          | 'expired'
          | 'removed'
          | null;
        reason: string | null;
        note: string | null;
      }[];
    };
    ListingDecisionBody: {
      /** @enum {string} */
      decision: 'approve' | 'reject' | 'remove';
      /** @enum {string} */
      reasonCode?:
        | 'prohibited_item'
        | 'counterfeit'
        | 'misleading_price'
        | 'wrong_category'
        | 'poor_photos'
        | 'contact_in_text'
        | 'duplicate'
        | 'scam_suspected'
        | 'offensive'
        | 'other';
      note?: string;
    };
    ListingDecisionResult: {
      /** Format: uuid */
      caseId: string;
      /** @enum {string} */
      listingStatus:
        'draft' | 'pending_review' | 'active' | 'rejected' | 'sold' | 'expired' | 'removed';
      seller: {
        /** Format: uuid */
        id: string;
        /** @enum {string} */
        status: 'active' | 'limited' | 'suspended' | 'banned' | 'deleted';
        strikes: number;
      };
    };
    AdminReportPage: {
      reports: components['schemas']['AdminReport'][];
      /** Format: uuid */
      nextCursor: string | null;
    };
    AdminReport: {
      /** Format: uuid */
      id: string;
      /** @enum {string} */
      targetType: 'listing' | 'user';
      /** Format: uuid */
      targetId: string;
      /** @enum {string} */
      reason:
        'prohibited' | 'scam' | 'wrong_category' | 'duplicate' | 'offensive' | 'sold' | 'other';
      details: string | null;
      /** @enum {string} */
      status: 'open' | 'actioned' | 'dismissed';
      /** Format: uuid */
      reporterId: string;
      /** Format: uuid */
      caseId: string | null;
      /** Format: date-time */
      createdAt: string;
      /** Format: date-time */
      handledAt: string | null;
    };
    ReportGroupPage: {
      groups: components['schemas']['ReportGroup'][];
      /** Format: uuid */
      nextCursor: string | null;
    };
    ReportGroup: {
      /** @enum {string} */
      targetType: 'listing' | 'user';
      /** Format: uuid */
      targetId: string;
      openCount: number;
      reasons: {
        [key: string]: number;
      };
      /** Format: date-time */
      since: string;
      listing: {
        /** Format: uuid */
        id: string;
        title: string;
        /** @enum {string} */
        status: 'draft' | 'pending_review' | 'active' | 'rejected' | 'sold' | 'expired' | 'removed';
        priceMinor: number;
        currency: string;
        /** Format: uuid */
        categoryId: string;
        /** Format: uuid */
        cityId: string;
        /** Format: uri */
        image: string | null;
      } | null;
      owner: {
        /** Format: uuid */
        id: string;
        displayName: string | null;
        /** @enum {string} */
        status: 'active' | 'limited' | 'suspended' | 'banned' | 'deleted';
        trustScore: number;
        strikes: number;
      } | null;
      reports: {
        /** Format: uuid */
        id: string;
        /** @enum {string} */
        targetType: 'listing' | 'user';
        /** Format: uuid */
        targetId: string;
        /** @enum {string} */
        reason:
          'prohibited' | 'scam' | 'wrong_category' | 'duplicate' | 'offensive' | 'sold' | 'other';
        details: string | null;
        /** @enum {string} */
        status: 'open' | 'actioned' | 'dismissed';
        /** Format: uuid */
        reporterId: string;
        /** Format: uuid */
        caseId: string | null;
        /** Format: date-time */
        createdAt: string;
        /** Format: date-time */
        handledAt: string | null;
        reporter: {
          /** Format: uuid */
          id: string;
          displayName: string | null;
          /** @enum {string} */
          status: 'active' | 'limited' | 'suspended' | 'banned' | 'deleted';
          trustScore: number;
          strikes: number;
          reportsActioned: number;
          reportsDismissed: number;
        };
      }[];
    };
    ResolveReportBody: {
      /** @enum {string} */
      resolution: 'actioned' | 'dismissed';
      note?: string;
    };
    AppealDecisionBody: {
      /** @enum {string} */
      decision: 'accept' | 'reject';
      note: string;
    };
    Appeal: {
      /** Format: uuid */
      id: string;
      /** @enum {string} */
      targetType: 'listing' | 'user';
      /** Format: uuid */
      targetId: string;
      message: string;
      /** @enum {string} */
      status: 'open' | 'accepted' | 'rejected' | 'withdrawn';
      /** Format: date-time */
      createdAt: string;
    };
    SlaMetrics: {
      targetSec: number;
      decided: number;
      medianSec: number | null;
      p90Sec: number | null;
      withinTarget: number | null;
      waiting: {
        count: number;
        overdue: number;
        /** Format: date-time */
        oldestSince: string | null;
      };
      days: {
        /** Format: date */
        date: string;
        decided: number;
        medianSec: number | null;
        p90Sec: number | null;
        withinTarget: number | null;
      }[];
    };
    AdminUser: {
      /** Format: uuid */
      id: string;
      displayName: string | null;
      /** @enum {string} */
      status: 'active' | 'limited' | 'suspended' | 'banned' | 'deleted';
      trustScore: number;
      strikes: number;
      /** @enum {string} */
      role: 'user' | 'pro' | 'moderator' | 'senior_moderator' | 'admin';
      /** @enum {string} */
      locale: 'so' | 'en' | 'ar';
      /** @enum {string} */
      trustTier: 'new' | 'established' | 'pro';
      /** Format: date-time */
      statusUntil: string | null;
      statusReason: string | null;
      badges: ('phone_verified' | 'id_verified' | 'pro_seller')[];
      identities: components['schemas']['MaskedIdentity'][];
      /** Format: date-time */
      createdAt: string;
      /** Format: date-time */
      lastActiveAt: string | null;
      listingCounts: {
        [key: string]: number;
      };
      listings: {
        /** Format: uuid */
        id: string;
        title: string;
        /** @enum {string} */
        status: 'draft' | 'pending_review' | 'active' | 'rejected' | 'sold' | 'expired' | 'removed';
        statusReason: string | null;
        /** Format: date-time */
        createdAt: string;
      }[];
      reportsReceived: {
        /** Format: uuid */
        id: string;
        /** @enum {string} */
        targetType: 'listing' | 'user';
        /** Format: uuid */
        targetId: string;
        /** @enum {string} */
        reason:
          'prohibited' | 'scam' | 'wrong_category' | 'duplicate' | 'offensive' | 'sold' | 'other';
        details: string | null;
        /** @enum {string} */
        status: 'open' | 'actioned' | 'dismissed';
        /** Format: uuid */
        reporterId: string;
        /** Format: uuid */
        caseId: string | null;
        /** Format: date-time */
        createdAt: string;
        /** Format: date-time */
        handledAt: string | null;
      }[];
      reportsFiledCount: number;
      reportsFiled: {
        /** Format: uuid */
        id: string;
        /** @enum {string} */
        targetType: 'listing' | 'user';
        /** Format: uuid */
        targetId: string;
        /** @enum {string} */
        reason:
          'prohibited' | 'scam' | 'wrong_category' | 'duplicate' | 'offensive' | 'sold' | 'other';
        details: string | null;
        /** @enum {string} */
        status: 'open' | 'actioned' | 'dismissed';
        /** Format: uuid */
        reporterId: string;
        /** Format: uuid */
        caseId: string | null;
        /** Format: date-time */
        createdAt: string;
        /** Format: date-time */
        handledAt: string | null;
      }[];
      strikeHistory: {
        /** Format: uuid */
        id: string;
        /** Format: uuid */
        caseId: string;
        reasonCode: string;
        /** Format: date-time */
        createdAt: string;
        /** Format: date-time */
        revokedAt: string | null;
      }[];
      sessions: {
        /** Format: uuid */
        id: string;
        /** @enum {string} */
        platform: 'android' | 'ios' | 'web';
        appVersion: string | null;
        /** Format: date-time */
        signedInAt: string;
        /** Format: date-time */
        lastActiveAt: string;
      }[];
      history: {
        /** Format: uuid */
        caseId: string;
        /** @enum {string} */
        targetType: 'listing' | 'user' | 'message' | 'media';
        /** Format: uuid */
        targetId: string;
        action: string;
        reasonCode: string | null;
        note: string | null;
        /** Format: uuid */
        actorId: string | null;
        actorName: string | null;
        /** Format: date-time */
        createdAt: string;
      }[];
      linkedAccounts: {
        /** Format: uuid */
        id: string;
        displayName: string | null;
        /** @enum {string} */
        status: 'active' | 'limited' | 'suspended' | 'banned' | 'deleted';
        trustScore: number;
        strikes: number;
        sharedDevices: number;
      }[];
    };
    LimitUserBody: {
      /** @enum {string} */
      reasonCode:
        | 'prohibited_item'
        | 'counterfeit'
        | 'misleading_price'
        | 'wrong_category'
        | 'poor_photos'
        | 'contact_in_text'
        | 'duplicate'
        | 'scam_suspected'
        | 'offensive'
        | 'other';
      note?: string;
      days?: number;
    };
    UserRestriction: {
      /** Format: uuid */
      userId: string;
      /** @enum {string} */
      status: 'active' | 'limited' | 'suspended' | 'banned' | 'deleted';
      /** Format: date-time */
      until: string | null;
    };
    SuspendUserBody: {
      /** @enum {string} */
      reasonCode:
        | 'prohibited_item'
        | 'counterfeit'
        | 'misleading_price'
        | 'wrong_category'
        | 'poor_photos'
        | 'contact_in_text'
        | 'duplicate'
        | 'scam_suspected'
        | 'offensive'
        | 'other';
      note?: string;
      days: number;
    };
    BanUserBody: {
      /** @enum {string} */
      reasonCode:
        | 'prohibited_item'
        | 'counterfeit'
        | 'misleading_price'
        | 'wrong_category'
        | 'poor_photos'
        | 'contact_in_text'
        | 'duplicate'
        | 'scam_suspected'
        | 'offensive'
        | 'other';
      note: string;
    };
    UnbanUserBody: {
      note: string;
    };
    UserBadgeBody: {
      /** @enum {string} */
      badge: 'pro_business';
      granted: boolean;
      note?: string;
    };
    BannedTermPage: {
      terms: components['schemas']['BannedTerm'][];
      /** Format: uuid */
      nextCursor: string | null;
    };
    BannedTerm: {
      /** Format: uuid */
      id: string;
      /** @enum {string} */
      locale: 'so' | 'en' | 'ar';
      /** @enum {string} */
      kind: 'literal' | 'regex';
      pattern: string;
      /** @enum {string} */
      action: 'block' | 'review';
      /** Format: date-time */
      updatedAt: string;
    };
    CreateBannedTermBody: {
      /** @enum {string} */
      locale: 'so' | 'en' | 'ar';
      /**
       * @default literal
       * @enum {string}
       */
      kind?: 'literal' | 'regex';
      pattern: string;
      /** @enum {string} */
      action: 'block' | 'review';
    };
    TestBannedTermsBody: {
      text: string;
      term?: {
        /**
         * @default literal
         * @enum {string}
         */
        kind?: 'literal' | 'regex';
        pattern: string;
      };
    };
    BannedTermsTest: {
      text: string;
      matches: {
        start: number;
        end: number;
        /** @enum {string} */
        kind: 'literal' | 'regex';
        pattern: string;
        /** @enum {string|null} */
        action: 'block' | 'review' | null;
      }[];
    };
    UpdateBannedTermBody: {
      /** @enum {string} */
      locale?: 'so' | 'en' | 'ar';
      /** @enum {string} */
      kind?: 'literal' | 'regex';
      pattern?: string;
      /** @enum {string} */
      action?: 'block' | 'review';
    };
    CreateAppealBody:
      | {
          /** @enum {string} */
          targetType: 'listing';
          /** Format: uuid */
          targetId: string;
          message: string;
        }
      | {
          /** @enum {string} */
          targetType: 'user';
          message: string;
        };
    DashboardMetrics: {
      /** Format: date-time */
      generatedAt: string;
      days: number;
      newListings: {
        total: number;
        byDay: {
          /** Format: date */
          date: string;
          count: number;
        }[];
      };
      approval: {
        reviewed: number;
        approved: number;
        rate: number | null;
      };
      review: {
        targetSec: number;
        decided: number;
        medianSec: number | null;
        p90Sec: number | null;
        withinTarget: number | null;
      };
      openCases: number;
      reportReasons: {
        /** @enum {string} */
        reason:
          'prohibited' | 'scam' | 'wrong_category' | 'duplicate' | 'offensive' | 'sold' | 'other';
        count: number;
      }[];
      activeListings: {
        total: number;
        byCity: {
          /** Format: uuid */
          id: string;
          names: {
            so: string;
            en: string | null;
            ar: string | null;
          };
          count: number;
        }[];
        byCategory: {
          /** Format: uuid */
          id: string;
          names: {
            so: string;
            en: string | null;
            ar: string | null;
          };
          count: number;
        }[];
      };
      otp: {
        provider: string;
        channel: string;
        sent: number;
        arrived: number;
        failed: number;
        rate: number | null;
      }[];
    };
    AuditLogPage: {
      entries: components['schemas']['AuditLogEntry'][];
      /** Format: uuid */
      nextCursor: string | null;
    };
    AuditLogEntry: {
      /** Format: uuid */
      id: string;
      actor: {
        /** Format: uuid */
        id: string;
        displayName: string | null;
        /** @enum {string|null} */
        role: 'user' | 'pro' | 'moderator' | 'senior_moderator' | 'admin' | null;
      } | null;
      action: string;
      entity: string;
      entityId: string | null;
      diff: unknown;
      ip: string | null;
      /** Format: date-time */
      createdAt: string;
    };
    AdminCategories: {
      categories: components['schemas']['AdminCategory'][];
    };
    AdminCategory: {
      /** Format: uuid */
      id: string;
      slug: string;
      /** Format: uuid */
      parentId: string | null;
      names: {
        so: string;
        en: string | null;
        ar: string | null;
      };
      icon: string | null;
      isActive: boolean;
      requiresReview: boolean;
      reviewAbovePriceMinor: number | null;
      maxPriceMinor: number | null;
      listingTtlDays: number;
      listings: {
        total: number;
        active: number;
      };
      attributes: components['schemas']['AdminAttribute'][];
    };
    AdminAttribute: {
      /** Format: uuid */
      id: string;
      /** Format: uuid */
      categoryId: string;
      key: string;
      /** @enum {string} */
      type: 'enum' | 'multi_enum' | 'int' | 'decimal' | 'bool' | 'text';
      labels: {
        so: string;
        en: string | null;
        ar: string | null;
      };
      required: boolean;
      filterable: boolean;
      unit: string | null;
      validation: {
        [key: string]: number | boolean;
      };
      options: {
        value: string;
        labels: {
          so: string;
          en: string | null;
          ar: string | null;
        };
      }[];
    };
    CreateCategoryBody: {
      slug: string;
      names: {
        so: string;
        /** @default null */
        en?: string | null;
        /** @default null */
        ar?: string | null;
      };
      /**
       * Format: uuid
       * @default null
       */
      parentId?: string | null;
      /** @default null */
      icon?: string | null;
      /** @default true */
      isActive?: boolean;
      /** @default false */
      requiresReview?: boolean;
      /** @default null */
      reviewAbovePriceMinor?: number | null;
      /** @default null */
      maxPriceMinor?: number | null;
      /** @default 30 */
      listingTtlDays?: number;
    };
    OrderCategoriesBody: {
      /** Format: uuid */
      parentId: string | null;
      ids: string[];
    };
    UpdateCategoryBody: {
      /** Format: uuid */
      parentId?: string | null;
      names?: {
        so: string;
        /** @default null */
        en?: string | null;
        /** @default null */
        ar?: string | null;
      };
      icon?: string | null;
      isActive?: boolean;
      requiresReview?: boolean;
      reviewAbovePriceMinor?: number | null;
      maxPriceMinor?: number | null;
      listingTtlDays?: number;
    };
    CreateAttributeBody: {
      key: string;
      /** @enum {string} */
      type: 'enum' | 'multi_enum' | 'int' | 'decimal' | 'bool' | 'text';
      labels: {
        so: string;
        /** @default null */
        en?: string | null;
        /** @default null */
        ar?: string | null;
      };
      /** @default false */
      required?: boolean;
      /** @default false */
      filterable?: boolean;
      /** @default null */
      unit?: string | null;
      /** @default {} */
      validation?: {
        [key: string]: number | boolean;
      };
      /** @default [] */
      options?: {
        value: string;
        labels: {
          so: string;
          /** @default null */
          en?: string | null;
          /** @default null */
          ar?: string | null;
        };
      }[];
    };
    OrderAttributesBody: {
      ids: string[];
    };
    UpdateAttributeBody: {
      labels?: {
        so: string;
        /** @default null */
        en?: string | null;
        /** @default null */
        ar?: string | null;
      };
      required?: boolean;
      filterable?: boolean;
      unit?: string | null;
      validation?: {
        [key: string]: number | boolean;
      };
      options?: {
        value: string;
        labels: {
          so: string;
          /** @default null */
          en?: string | null;
          /** @default null */
          ar?: string | null;
        };
      }[];
      acknowledged?: boolean;
    };
    AdminLocations: {
      regions: components['schemas']['AdminRegion'][];
    };
    AdminRegion: {
      /** Format: uuid */
      id: string;
      slug: string;
      names: {
        so: string;
        en: string;
        ar: string;
      };
      cities: components['schemas']['AdminCity'][];
    };
    AdminCity: {
      /** Format: uuid */
      id: string;
      /** Format: uuid */
      regionId: string;
      slug: string;
      names: {
        so: string;
        en: string;
        ar: string;
      };
      center: {
        lat: number;
        lng: number;
      } | null;
      isLaunchCity: boolean;
      listings: number;
      districts: components['schemas']['AdminDistrict'][];
    };
    AdminDistrict: {
      /** Format: uuid */
      id: string;
      /** Format: uuid */
      cityId: string;
      slug: string;
      names: {
        so: string;
        en: string;
        ar: string;
      };
      center: {
        lat: number;
        lng: number;
      } | null;
      listings: number;
    };
    CreateRegionBody: {
      slug: string;
      names: {
        so: string;
        en: string;
        ar: string;
      };
    };
    UpdateRegionBody: {
      names: {
        so: string;
        en: string;
        ar: string;
      };
    };
    CreateCityBody: {
      /** Format: uuid */
      regionId: string;
      names: {
        so: string;
        en: string;
        ar: string;
      };
      /** @default null */
      center?: {
        lat: number;
        lng: number;
      } | null;
      /** @default false */
      isLaunchCity?: boolean;
      slug: string;
    };
    UpdateCityBody: {
      /** Format: uuid */
      regionId?: string;
      names?: {
        so: string;
        en: string;
        ar: string;
      };
      center?: {
        lat: number;
        lng: number;
      } | null;
      isLaunchCity?: boolean;
    };
    CreateDistrictBody: {
      /** Format: uuid */
      cityId: string;
      slug: string;
      names: {
        so: string;
        en: string;
        ar: string;
      };
      /** @default null */
      center?: {
        lat: number;
        lng: number;
      } | null;
    };
    UpdateDistrictBody: {
      names?: {
        so: string;
        en: string;
        ar: string;
      };
      center?: {
        lat: number;
        lng: number;
      } | null;
    };
  };
  responses: never;
  parameters: never;
  requestBodies: never;
  headers: never;
  pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
  HealthController_live: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['LivenessResponse'];
        };
      };
    };
  };
  HealthController_ready: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ReadinessResponse'];
        };
      };
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ReadinessResponse'];
        };
      };
    };
  };
  AuthController_requestOtp: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['OtpRequestBody'];
      };
    };
    responses: {
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OtpRequestAccepted'];
        };
      };
      /** @description PHONE_NOT_SUPPORTED, DEVICE_ID_REQUIRED, VALIDATION_FAILED */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description RATE_LIMITED */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description OTP_DELIVERY_FAILED */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  AuthController_verifyOtp: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['OtpVerifyBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OtpVerifyResponse'];
        };
      };
      /** @description OTP_INVALID (details.attemptsRemaining), OTP_EXPIRED, OTP_ATTEMPTS_EXCEEDED, CONSENT_REQUIRED (details: current versions; the code stays valid) */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description ACCOUNT_BANNED, ACCOUNT_SUSPENDED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description RATE_LIMITED */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  AuthController_requestMagicLink: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['MagicLinkRequestBody'];
      };
    };
    responses: {
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OtpRequestAccepted'];
        };
      };
      /** @description DEVICE_ID_REQUIRED, VALIDATION_FAILED */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description RATE_LIMITED */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description EMAIL_DELIVERY_FAILED */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  AuthController_verifyMagicLink: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['EmailVerifyBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OtpVerifyResponse'];
        };
      };
      /** @description MAGIC_LINK_INVALID, CONSENT_REQUIRED (details: current versions; the link stays valid) */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description ACCOUNT_BANNED, ACCOUNT_SUSPENDED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description RATE_LIMITED */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  AuthController_refresh: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['RefreshBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['RefreshResponse'];
        };
      };
      /** @description REFRESH_TOKEN_INVALID */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description ACCOUNT_BANNED, ACCOUNT_SUSPENDED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description RATE_LIMITED */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  AuthController_logout: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Signed out */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  AuthController_logoutAll: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Signed out everywhere */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  IdentityController_requestPhone: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['LinkPhoneRequestBody'];
      };
    };
    responses: {
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OtpRequestAccepted'];
        };
      };
      /** @description RATE_LIMITED */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  IdentityController_verifyPhone: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['LinkPhoneVerifyBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['IdentityList'];
        };
      };
      /** @description IDENTITY_IN_USE (another account has it), IDENTITY_ALREADY_LINKED */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description RATE_LIMITED */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  IdentityController_requestEmail: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['LinkEmailRequestBody'];
      };
    };
    responses: {
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OtpRequestAccepted'];
        };
      };
      /** @description RATE_LIMITED */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  IdentityController_verifyEmail: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['LinkEmailVerifyBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['IdentityList'];
        };
      };
      /** @description MAGIC_LINK_INVALID */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description IDENTITY_IN_USE (another account has it), IDENTITY_ALREADY_LINKED */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description RATE_LIMITED */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  TwoFactorController_setup: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['TwoFactorSetup'];
        };
      };
      /** @description CONFLICT: already set up */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  TwoFactorController_verify: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['TwoFactorCodeBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['TwoFactorSession'];
        };
      };
      /** @description TWO_FACTOR_INVALID */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description RATE_LIMITED */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  TwoFactorController_disable: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['TwoFactorCodeBody'];
      };
    };
    responses: {
      /** @description Disabled */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description TWO_FACTOR_INVALID */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description RATE_LIMITED */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  MeController_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Me'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  MeController_remove: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Deleted */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  MeController_update: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['UpdateMeBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Me'];
        };
      };
      /** @description VALIDATION_FAILED, DISPLAY_NAME_NOT_ALLOWED */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description RATE_LIMITED */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  MeController_export: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AccountExport'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description RATE_LIMITED */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  MeController_listSessions: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SessionList'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  MeController_revokeSession: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Signed out */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  CategoriesController_list: {
    parameters: {
      query?: {
        locale?: 'so' | 'en' | 'ar';
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CategoriesResponse'];
        };
      };
      /** @description Not modified */
      304: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  LocationsController_list: {
    parameters: {
      query?: {
        locale?: 'so' | 'en' | 'ar';
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['LocationsResponse'];
        };
      };
      /** @description Not modified */
      304: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  MediaController_createUpload: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['UploadUrlBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['UploadUrlResponse'];
        };
      };
      /** @description IDEMPOTENCY_KEY_REUSED, IDEMPOTENCY_IN_PROGRESS */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  MediaController_complete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Media'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description MEDIA_NOT_UPLOADED, MEDIA_SIZE_MISMATCH */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  MediaController_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Media'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  SearchController_list: {
    parameters: {
      query?: {
        /** @description Words to look for */
        q?: string;
        /** @description ID or slug; includes the categories below it */
        category?: string;
        /** @description ID or slug */
        city?: string;
        /** @description ID, or slug together with `city` */
        district?: string;
        /** @description US cents */
        price_min?: number;
        /** @description US cents */
        price_max?: number;
        /** @description One or more of new, like_new, good, fair, for_parts, separated by commas */
        condition?: string | string[];
        attrs?: {
          [key: string]: string | string[];
        };
        /** @description Default: relevance with `q`, otherwise newest */
        sort?: 'newest' | 'price_asc' | 'price_desc' | 'relevance';
        /** @description `nextCursor` of the previous page */
        cursor?: string;
        /** @description 1 to 50, default 20 */
        limit?: number;
        fields?: 'card';
        /** @description Add result counts */
        facets?: '0' | '1';
        locale?: 'so' | 'en' | 'ar';
        /** @description Filterable attribute of the category, e.g. `attrs[brand]=samsung,tecno` */
        'attrs[key]'?: unknown;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SearchListingsResponse'];
        };
      };
      /** @description Not modified */
      304: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ListingsController_create: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CreateListingBody'];
      };
    };
    responses: {
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Listing'];
        };
      };
      /** @description VALIDATION_FAILED, IDEMPOTENCY_KEY_REQUIRED */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description IDEMPOTENCY_KEY_REUSED, IDEMPOTENCY_IN_PROGRESS */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description RATE_LIMITED */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ListingsController_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ListingDetail'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ListingsController_remove: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Removed */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ListingsController_update: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['UpdateListingBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Listing'];
        };
      };
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description LISTING_STATE_INVALID, DUPLICATE_LISTING */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ListingsController_view: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Noted, also for listings that do not exist */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  ListingsController_publish: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Listing'];
        };
      };
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description PHONE_REQUIRED, POSTING_RESTRICTED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description DUPLICATE_LISTING, LISTING_LIMIT_REACHED, LISTING_STATE_INVALID */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ListingsController_markSold: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Listing'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description LISTING_STATE_INVALID */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ListingsController_renew: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Listing'];
        };
      };
      /** @description PHONE_REQUIRED, POSTING_RESTRICTED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description RENEWAL_LIMIT_REACHED, LISTING_LIMIT_REACHED, DUPLICATE_LISTING, LISTING_STATE_INVALID */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ListingsController_bump: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Listing'];
        };
      };
      /** @description PHONE_REQUIRED, POSTING_RESTRICTED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description BUMP_TOO_SOON, LISTING_STATE_INVALID */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  MyListingsController_list: {
    parameters: {
      query?: {
        status?:
          'draft' | 'pending_review' | 'active' | 'rejected' | 'sold' | 'expired' | 'removed';
        cursor?: string;
        limit?: number;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ListingPage'];
        };
      };
    };
  };
  SellersController_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['PublicProfile'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  SellersController_listings: {
    parameters: {
      query?: {
        /** @description `nextCursor` of the previous page */
        cursor?: string;
        /** @description 1 to 50, default 20 */
        limit?: number;
        locale?: 'so' | 'en' | 'ar';
      };
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SellerListings'];
        };
      };
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  SitemapController_overview: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SitemapResponse'];
        };
      };
    };
  };
  SitemapController_listings: {
    parameters: {
      query?: {
        /** @description From 0 */
        page?: number;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SitemapListingsResponse'];
        };
      };
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  FavoritesController_add: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        listingId: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Added */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description LISTING_STATE_INVALID */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  FavoritesController_remove: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        listingId: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Removed */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  FavoritesController_list: {
    parameters: {
      query?: {
        cursor?: string;
        limit?: number;
        locale?: 'so' | 'en' | 'ar';
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['FavoritesPage'];
        };
      };
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  SavedSearchesController_list: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SavedSearchList'];
        };
      };
    };
  };
  SavedSearchesController_create: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CreateSavedSearchBody'];
      };
    };
    responses: {
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SavedSearch'];
        };
      };
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /**
       * @description SAVED_SEARCH_LIMIT_REACHED
       *
       *     IDEMPOTENCY_KEY_REUSED, IDEMPOTENCY_IN_PROGRESS
       */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  SavedSearchesController_remove: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Deleted */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ContactsController_reveal: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['RevealContactBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Contact'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description PHONE_REQUIRED, SELF_ACTION_NOT_ALLOWED, USER_BLOCKED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description LISTING_STATE_INVALID, CONTACT_UNAVAILABLE */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  BlocksController_block: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        userId: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Blocked */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description SELF_ACTION_NOT_ALLOWED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description RATE_LIMITED */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  BlocksController_unblock: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        userId: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Not blocked any more */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  ReportsController_create: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CreateReportBody'];
      };
    };
    responses: {
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Report'];
        };
      };
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description SELF_ACTION_NOT_ALLOWED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description IDEMPOTENCY_KEY_REUSED, IDEMPOTENCY_IN_PROGRESS */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description RATE_LIMITED */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ReportsController_list: {
    parameters: {
      query?: {
        cursor?: string;
        limit?: number;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ReportPage'];
        };
      };
    };
  };
  NotificationsController_list: {
    parameters: {
      query?: {
        cursor?: string;
        limit?: number;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['NotificationPage'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  NotificationsController_read: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ReadNotificationsBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['UnreadCount'];
        };
      };
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  NotificationsController_register: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['RegisterPushTokenBody'];
      };
    };
    responses: {
      /** @description Saved */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description RATE_LIMITED */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  NotificationsController_unregister: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Removed */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  NotificationsController_preferences: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['NotificationPreferences'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  NotificationsController_updatePreferences: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['UpdateNotificationPreferencesBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['NotificationPreferences'];
        };
      };
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description RATE_LIMITED */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ModerationAdminController_queue: {
    parameters: {
      query?: {
        city?: string;
        category?: string;
        source?: 'auto' | 'report' | 'new_user' | 'keyword' | 'appeal' | 'staff';
        minAgeMinutes?: number;
        minPriority?: number;
        decidableByMe?: 'true' | 'false';
        cursor?: string;
        limit?: number;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ModerationQueue'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ModerationAdminController_claim: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CaseClaim'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description CASE_CLAIMED (details.until), CONFLICT (closed) */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ModerationAdminController_release: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Free, or claimed by somebody else */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ModerationAdminController_close: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CloseCaseBody'];
      };
    };
    responses: {
      /** @description Closed */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description CASE_CLAIMED, CONFLICT */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ModerationAdminController_review: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ListingReview'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ModerationAdminController_decide: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ListingDecisionBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ListingDecisionResult'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description CASE_CLAIMED, LISTING_STATE_INVALID, CONFLICT (an appeal is open) */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ModerationAdminController_listReports: {
    parameters: {
      query?: {
        status?: 'open' | 'actioned' | 'dismissed';
        targetType?: 'listing' | 'user';
        reason?:
          'prohibited' | 'scam' | 'wrong_category' | 'duplicate' | 'offensive' | 'sold' | 'other';
        cursor?: string;
        limit?: number;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AdminReportPage'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ModerationAdminController_listReportGroups: {
    parameters: {
      query?: {
        targetType?: 'listing' | 'user';
        reason?:
          'prohibited' | 'scam' | 'wrong_category' | 'duplicate' | 'offensive' | 'sold' | 'other';
        cursor?: string;
        limit?: number;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ReportGroupPage'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ModerationAdminController_resolve: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ResolveReportBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AdminReport'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description CASE_CLAIMED, CONFLICT (answered already) */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ModerationAdminController_decideAppeal: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['AppealDecisionBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Appeal'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description APPEAL_NEEDS_OTHER_REVIEWER, SELF_ACTION_NOT_ALLOWED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description CASE_CLAIMED, CONFLICT (closed) */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  ModerationAdminController_slaMetrics: {
    parameters: {
      query?: {
        days?: number;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SlaMetrics'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  AdminUsersController_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AdminUser'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  AdminUsersController_limit: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['LimitUserBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['UserRestriction'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description CASE_CLAIMED, CONFLICT (restricted already, or not at all) */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  AdminUsersController_suspend: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['SuspendUserBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['UserRestriction'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description CASE_CLAIMED, CONFLICT (restricted already, or not at all) */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  AdminUsersController_ban: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['BanUserBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['UserRestriction'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description CASE_CLAIMED, CONFLICT (restricted already, or not at all) */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  AdminUsersController_unban: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['UnbanUserBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['UserRestriction'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description CASE_CLAIMED, CONFLICT (restricted already, or not at all) */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  AdminUsersController_setBadge: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['UserBadgeBody'];
      };
    };
    responses: {
      /** @description Saved */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  BannedTermsController_list: {
    parameters: {
      query?: {
        locale?: 'so' | 'en' | 'ar';
        q?: string;
        cursor?: string;
        limit?: number;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['BannedTermPage'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  BannedTermsController_create: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CreateBannedTermBody'];
      };
    };
    responses: {
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['BannedTerm'];
        };
      };
      /** @description VALIDATION_FAILED, also for a pattern that could be slow */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /**
       * @description CONFLICT
       *
       *     IDEMPOTENCY_KEY_REUSED, IDEMPOTENCY_IN_PROGRESS
       */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  BannedTermsController_test: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['TestBannedTermsBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['BannedTermsTest'];
        };
      };
      /** @description VALIDATION_FAILED, also for a pattern that could be slow */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  BannedTermsController_delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Deleted */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  BannedTermsController_update: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['UpdateBannedTermBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['BannedTerm'];
        };
      };
      /** @description VALIDATION_FAILED, also for a pattern that could be slow */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description CONFLICT */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  AppealsController_create: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CreateAppealBody'];
      };
    };
    responses: {
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Appeal'];
        };
      };
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /**
       * @description APPEAL_NOT_POSSIBLE
       *
       *     IDEMPOTENCY_KEY_REUSED, IDEMPOTENCY_IN_PROGRESS
       */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  InsightsController_metrics: {
    parameters: {
      query?: {
        days?: number;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DashboardMetrics'];
        };
      };
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  InsightsController_audit: {
    parameters: {
      query?: {
        actorId?: string;
        action?:
          | 'auth.login'
          | 'auth.logout'
          | 'auth.logout_all'
          | 'auth.token_reuse'
          | 'auth.session_revoked'
          | 'auth.identity_linked'
          | 'account.deleted'
          | 'account.exported'
          | 'trust.changed'
          | 'staff.two_factor_setup'
          | 'staff.two_factor_enabled'
          | 'staff.two_factor_verified'
          | 'staff.two_factor_disabled'
          | 'moderation.case_claimed'
          | 'moderation.case_released'
          | 'moderation.case_closed'
          | 'moderation.listing_decided'
          | 'moderation.user_status_changed'
          | 'moderation.badge_changed'
          | 'moderation.report_resolved'
          | 'moderation.appeal_decided'
          | 'moderation.term_created'
          | 'moderation.term_updated'
          | 'moderation.term_deleted'
          | 'catalog.category_created'
          | 'catalog.category_updated'
          | 'catalog.category_deleted'
          | 'catalog.categories_reordered'
          | 'catalog.attribute_created'
          | 'catalog.attribute_updated'
          | 'catalog.attribute_deleted'
          | 'catalog.attributes_reordered'
          | 'catalog.place_created'
          | 'catalog.place_updated'
          | 'catalog.place_deleted';
        entity?: string;
        entityId?: string;
        from?: string;
        to?: string;
        cursor?: string;
        limit?: number;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AuditLogPage'];
        };
      };
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  CategoriesAdminController_list: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AdminCategories'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  CategoriesAdminController_create: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CreateCategoryBody'];
      };
    };
    responses: {
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AdminCategory'];
        };
      };
      /** @description VALIDATION_FAILED */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /**
       * @description CONFLICT: `details.reason` is one of CATALOG_CONFLICTS
       *
       *     IDEMPOTENCY_KEY_REUSED, IDEMPOTENCY_IN_PROGRESS
       */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  CategoriesAdminController_order: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['OrderCategoriesBody'];
      };
    };
    responses: {
      /** @description Saved */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description VALIDATION_FAILED */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description CONFLICT: `details.reason` is one of CATALOG_CONFLICTS */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  CategoriesAdminController_delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Deleted */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description CONFLICT: `details.reason` is one of CATALOG_CONFLICTS */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  CategoriesAdminController_update: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['UpdateCategoryBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AdminCategory'];
        };
      };
      /** @description VALIDATION_FAILED */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description CONFLICT: `details.reason` is one of CATALOG_CONFLICTS */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  CategoriesAdminController_createAttribute: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CreateAttributeBody'];
      };
    };
    responses: {
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AdminAttribute'];
        };
      };
      /** @description VALIDATION_FAILED */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /**
       * @description CONFLICT: `details.reason` is one of CATALOG_CONFLICTS
       *
       *     IDEMPOTENCY_KEY_REUSED, IDEMPOTENCY_IN_PROGRESS
       */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  CategoriesAdminController_orderAttributes: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['OrderAttributesBody'];
      };
    };
    responses: {
      /** @description Saved */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description VALIDATION_FAILED */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description CONFLICT: `details.reason` is one of CATALOG_CONFLICTS */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  CategoriesAdminController_deleteAttribute: {
    parameters: {
      query?: {
        acknowledged?: 'true' | 'false';
      };
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Deleted */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description ATTRIBUTE_IN_USE: `details` has the numbers */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  CategoriesAdminController_updateAttribute: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['UpdateAttributeBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AdminAttribute'];
        };
      };
      /** @description VALIDATION_FAILED */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description ATTRIBUTE_IN_USE: `details` has the numbers */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  LocationsAdminController_list: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AdminLocations'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  LocationsAdminController_createRegion: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CreateRegionBody'];
      };
    };
    responses: {
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AdminRegion'];
        };
      };
      /** @description VALIDATION_FAILED */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /**
       * @description CONFLICT: `details.reason` is one of CATALOG_CONFLICTS
       *
       *     IDEMPOTENCY_KEY_REUSED, IDEMPOTENCY_IN_PROGRESS
       */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  LocationsAdminController_deleteRegion: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Deleted */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description CONFLICT: `details.reason` is one of CATALOG_CONFLICTS */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  LocationsAdminController_updateRegion: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['UpdateRegionBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AdminRegion'];
        };
      };
      /** @description VALIDATION_FAILED */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  LocationsAdminController_createCity: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CreateCityBody'];
      };
    };
    responses: {
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AdminCity'];
        };
      };
      /** @description VALIDATION_FAILED */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /**
       * @description CONFLICT: `details.reason` is one of CATALOG_CONFLICTS
       *
       *     IDEMPOTENCY_KEY_REUSED, IDEMPOTENCY_IN_PROGRESS
       */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  LocationsAdminController_deleteCity: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Deleted */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description CONFLICT: `details.reason` is one of CATALOG_CONFLICTS */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  LocationsAdminController_updateCity: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['UpdateCityBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AdminCity'];
        };
      };
      /** @description VALIDATION_FAILED */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  LocationsAdminController_createDistrict: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CreateDistrictBody'];
      };
    };
    responses: {
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AdminDistrict'];
        };
      };
      /** @description VALIDATION_FAILED */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /**
       * @description CONFLICT: `details.reason` is one of CATALOG_CONFLICTS
       *
       *     IDEMPOTENCY_KEY_REUSED, IDEMPOTENCY_IN_PROGRESS
       */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  LocationsAdminController_deleteDistrict: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Deleted */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description CONFLICT: `details.reason` is one of CATALOG_CONFLICTS */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
  LocationsAdminController_updateDistrict: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['UpdateDistrictBody'];
      };
    };
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AdminDistrict'];
        };
      };
      /** @description VALIDATION_FAILED */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      /** @description FORBIDDEN, TWO_FACTOR_REQUIRED */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ErrorResponse'];
        };
      };
    };
  };
}
