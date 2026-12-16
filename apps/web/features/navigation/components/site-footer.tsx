import type { JSX, ReactNode } from 'react';

import type { SiteBrand } from '../lib/load-brand';
import type { NavigationLink, NavigationSection } from '../lib/navigation';
import { Logo } from './logo';
import { MenuLink } from './menu-link';

type SiteFooterProps = {
  readonly brand: SiteBrand;
  readonly sections: readonly NavigationSection[];
  /** The social profiles, under the tagline; none draws nothing. */
  readonly social: readonly NavigationLink[];
  /** A fixed control after the admin's menus, such as "Cookie settings"; none draws nothing. */
  readonly action?: ReactNode;
};

/** On touch screens each footer link is a 44px row (P3-FE-17). */
const FOOTER_LINK_CLASS =
  'inline-flex items-center text-body-sm text-acc no-underline hover:text-acc-hi hover:underline pointer-coarse:min-h-11 pointer-coarse:min-w-11';

/**
 * The footer: the logo, the tagline and the social links, then one column per footer menu
 * (ui-ux-design-system.md 7.1). The menus come from the admin panel, in its order.
 */
export function SiteFooter({
  brand,
  sections,
  social,
  action = null,
}: SiteFooterProps): JSX.Element {
  return (
    <footer className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-7 border-t border-line pt-9 pb-10">
      <div className="flex flex-col items-start gap-2.5">
        <Logo brand={brand} placement="footer" />
        <p className="text-meta text-mute">{brand.tagline}</p>
        {social.length === 0 ? null : (
          <nav aria-label="Social">
            <ul className="flex flex-wrap gap-x-3 gap-y-1">
              {social.map((link) => (
                <li key={`${link.href} ${link.label}`}>
                  <MenuLink link={link} className={FOOTER_LINK_CLASS}>
                    {link.label}
                  </MenuLink>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
      {sections.map((section) => (
        <section key={section.title} className="flex flex-col gap-2">
          <h2 className="text-body-sm font-bold">{section.title}</h2>
          <ul className="flex flex-col gap-2 pointer-coarse:gap-0">
            {section.links.map((link) => (
              <li key={`${link.href} ${link.label}`}>
                <MenuLink link={link} className={FOOTER_LINK_CLASS}>
                  {link.label}
                </MenuLink>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {action === null ? null : <div className="flex flex-col items-start gap-2">{action}</div>}
    </footer>
  );
}
