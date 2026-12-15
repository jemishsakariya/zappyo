import Link from 'next/link';
import type { JSX } from 'react';

import type { SiteBrand } from '../lib/load-brand';
import type { NavigationSection } from '../lib/navigation';
import { Logo } from './logo';

type SiteFooterProps = {
  readonly brand: SiteBrand;
  readonly sections: readonly NavigationSection[];
};

/** The footer: the logo and tagline, then one column per menu section (ui-ux-design-system.md 7.1). */
export function SiteFooter({ brand, sections }: SiteFooterProps): JSX.Element {
  return (
    <footer className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-7 border-t border-line pt-9 pb-10">
      <div className="flex flex-col items-start gap-2.5">
        <Logo brand={brand} placement="footer" />
        <p className="text-meta text-mute">{brand.tagline}</p>
      </div>
      {sections.map((section) => (
        <section key={section.title} className="flex flex-col gap-2">
          <h2 className="text-body-sm font-bold">{section.title}</h2>
          {/* On touch screens each link is a 44px row (P3-FE-17). */}
          <ul className="flex flex-col gap-2 pointer-coarse:gap-0">
            {section.links.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="inline-flex items-center text-body-sm text-acc no-underline hover:text-acc-hi hover:underline pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </footer>
  );
}
