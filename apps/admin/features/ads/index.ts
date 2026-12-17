/**
 * Advertising (Phase 5, P5-AD-01 to P5-AD-10): the overview with the emergency switch, the providers,
 * placements, ad units and campaigns, the ad rules, ads.txt, consent and the provider reports, and the
 * top-bar chips that show while ads are off or in test mode. The panel never loads an ad provider's script
 * and never shows a secret (kyp/adminpanel/security.md section 10).
 */
export { AdConsentScreen } from './components/consent-screen';
export { AdCampaignsScreen } from './components/campaigns-screen';
export { AdPlacementsScreen } from './components/placements-screen';
export { AdProviderSettingsScreen } from './components/provider-settings-screen';
export { AdProvidersScreen } from './components/providers-screen';
export { AdReportsScreen, WAITING_FOR_PROVIDER_TEXT } from './components/reports-screen';
export { AdRulesScreen } from './components/ad-rules-screen';
export { AdsOverviewScreen } from './components/ads-overview-screen';
export { AdsStatusChips } from './components/ads-status-chips';
export { AdsTxtScreen } from './components/ads-txt-screen';
export { AdUnitsScreen } from './components/units-screen';
/** The ad numbers as the reports write them, for the dashboard's ad card (P7-AD-02). */
export { countText, moneyText } from './lib/report-format';
