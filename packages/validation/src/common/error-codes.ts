/**
 * Every error `code` the API can return (kyp/api-design.md section 4). The website and the admin panel
 * switch on these, never on the message. Add a code here before using it in the API.
 */
export const ERROR_CODES = [
  // 400
  'VALIDATION_ERROR',
  /** A reset or invite link that is unknown, used or expired. */
  'INVALID_TOKEN',
  // 401
  'UNAUTHENTICATED',
  'TOTP_REQUIRED',
  'INVALID_CREDENTIALS',
  // 403
  'FORBIDDEN',
  'CSRF_FAILED',
  /** Player registration is turned off in settings (group `registration`). */
  'REGISTRATION_CLOSED',
  /** The feature needs a confirmed email (cloud favorites, saved progress). */
  'EMAIL_NOT_VERIFIED',
  /** A public form's bot-check token is missing or was refused (decision 0029). */
  'BOT_CHECK_FAILED',
  /** Submissions are switched off, or the developer terms are not published (decision 0028 section 3). */
  'SUBMISSIONS_CLOSED',
  /** The feature is switched off in the `features` settings group (decision 0030 section 7). */
  'FEATURE_DISABLED',
  // 404
  'NOT_FOUND',
  'ROUTE_NOT_FOUND',
  // 409
  'ALREADY_EXISTS',
  'STALE_UPDATE',
  'SLUG_TAKEN',
  'INVALID_STATE_TRANSITION',
  /** A role that admins still hold cannot be deleted. */
  'ROLE_IN_USE',
  /**
   * The page is still marked for legal review (a seeded policy text, P4-BE-12): publish it again with
   * `confirmLegalReviewPending: true`, or clear the mark first.
   */
  'LEGAL_REVIEW_PENDING',
  /** The ad placement already has an ad unit; unlink that unit first (P5-BE-04). */
  'PLACEMENT_HAS_UNIT',
  /**
   * The developer terms changed since the form showed them: `details.currentVersion` is the version to show
   * and agree to (decision 0028 section 3).
   */
  'TERMS_CHANGED',
  /** Someone else changed the submission's status first; reload it (decision 0028 section 1). */
  'SUBMISSION_STATUS_CHANGED',
  /** The first request with this `Idempotency-Key` is still running; try again in a moment. */
  'IDEMPOTENCY_KEY_IN_PROGRESS',
  // 413
  'PAYLOAD_TOO_LARGE',
  'UPLOAD_TOO_LARGE',
  // 422
  'BUSINESS_RULE_FAILED',
  /** The change would leave no active Super Admin. */
  'LAST_SUPER_ADMIN',
  /** Built-in roles cannot be deleted, and the Super Admin role cannot be changed. */
  'SYSTEM_ROLE',
  /** Publishing refused: `details.missing` lists the publish requirement keys (game-pipeline.md section 11). */
  'GAME_NOT_READY',
  /** A category still holds games; delete it with a target category for them. */
  'CATEGORY_HAS_GAMES',
  /** A category with child categories cannot be merged or deleted; move or delete the children first. */
  'CATEGORY_HAS_CHILDREN',
  /** The change would put a category deeper than three levels. */
  'CATEGORY_TOO_DEEP',
  /** The change would put a category under itself or one of its own children. */
  'CATEGORY_CYCLE',
  /** The stored upload is not the size the browser declared; the upload must start again. */
  'UPLOAD_SIZE_MISMATCH',
  /**
   * A media asset that a game, category, collection or ad campaign uses cannot be deleted; `details.usage`
   * says where.
   */
  'MEDIA_IN_USE',
  /**
   * A published external game keeps its address: the new one failed its check. `details` has
   * `externalCheckStatus` and `failure` (game-pipeline.md section 12).
   */
  'EXTERNAL_URL_INVALID',
  /** The player already keeps the most favorites allowed (`FAVORITES_MAX`). */
  'FAVORITES_LIMIT',
  /** The game does not have the `PROGRESS` capability, so it cannot save progress (decision BE-0023). */
  'PROGRESS_NOT_SUPPORTED',
  /** The redirect would lead back to its own path, through other redirects or directly (P4-BE-03). */
  'REDIRECT_LOOP',
  /** A live page is at this path: a redirect from it would never be used (P4-BE-03). */
  'REDIRECT_FROM_LIVE_PAGE',
  /** A blog category that still holds posts cannot be deleted; move or delete them first (P4-BE-08). */
  'BLOG_CATEGORY_HAS_POSTS',
  /** A blog author who still has posts cannot be deleted; give them another author first (P4-BE-08). */
  'BLOG_AUTHOR_HAS_POSTS',
  'FAQ_GROUP_FULL',
  /**
   * An ad provider cannot be switched on while a field it needs is empty; `details.missing` lists them
   * (`missingProviderFields`, P5-BE-02).
   */
  'AD_PROVIDER_INCOMPLETE',
  /** One of the website's six ad placements: it cannot be deleted, only switched off (P5-BE-03). */
  'SYSTEM_PLACEMENT',
  /** The same `Idempotency-Key` was sent with a different body (decision 0028 section 4). */
  'IDEMPOTENCY_KEY_REUSED',
  /** The game type is not in the `submissions.allowedGameTypes` setting. */
  'GAME_TYPE_NOT_ALLOWED',
  /**
   * `uploads-finished` without the required files: `details.missing` lists the roles (`GAME_ZIP`, `ICON`)
   * (decision 0028 section 1).
   */
  'SUBMISSION_FILES_MISSING',
  /** A submission already has the most files of this role (`submissions.maxScreenshots`, one ZIP, one icon). */
  'SUBMISSION_FILE_LIMIT',
  // 429
  'RATE_LIMITED',
  /**
   * The email address already sent `submissions.maxPerEmailPerDay` submissions in the last 24 hours; with
   * `Retry-After` (decision 0028 section 4).
   */
  'SUBMISSION_LIMIT_REACHED',
  // 500
  'INTERNAL_ERROR',
  // 503
  'SERVICE_UNAVAILABLE',
  /** The bot-check provider did not answer in time or refused our key (decision 0029). */
  'BOT_CHECK_UNAVAILABLE',
  'STORAGE_UNAVAILABLE',
  'MAINTENANCE_MODE',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];
