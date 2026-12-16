import type { PublicSeo, StructuredDataType } from '@zappyo/validation';

/**
 * Whether a page may carry one structured-data type: on unless an admin turned it off for the item
 * (`seo.disabledStructuredData`). An old cached answer without a `seo` block keeps every type on.
 */
export function isStructuredDataOn(seo: PublicSeo | null, type: StructuredDataType): boolean {
  return seo === null || !seo.disabledStructuredData.includes(type);
}
