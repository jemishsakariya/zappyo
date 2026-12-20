/**
 * The facts only the owner can give, left in the policy pages as visible placeholders (P8-BE-19). An admin
 * replaces each one in the page editor before the page is published; the lawyer's review checks them too.
 * Every bracketed text in a policy page must be one of these (`policy-pages.test.ts`).
 */
export const OWNER = {
  /** The person or company that runs Zappyo and is responsible for the site and its data. */
  legalName: '[OWNER: legal name]',
  postalAddress: '[OWNER: postal address]',
  /** Where that person or company is established. */
  country: '[OWNER: country of establishment]',
  /** One address for privacy, copyright and legal questions. */
  contactEmail: '[OWNER: contact email]',
  /** The youngest age at which someone may open a player account. The code sets none. */
  minimumAge: '[OWNER: minimum age]',
  /** The law that governs the terms, for example "the laws of Ireland". */
  governingLaw: '[OWNER: governing law]',
  /** The courts that hear disputes, for example "the courts of Dublin". */
  courts: '[OWNER: courts]',
  /** The company that runs our server, and its country (not chosen yet). */
  hostingProvider: '[OWNER: hosting provider and country]',
  /** A representative in the EU and the UK, needed when the owner is established outside them. */
  representative: '[OWNER: EU and UK representative, if needed]',
  /** The agent registered with the US Copyright Office, if the owner registers one. */
  copyrightAgent: '[OWNER: designated copyright agent]',
} as const;

/** Every placeholder, for the tests. */
export const OWNER_PLACEHOLDERS: readonly string[] = Object.values(OWNER);
