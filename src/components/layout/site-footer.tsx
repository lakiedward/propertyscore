import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BrandMark } from '@/components/brand/brand-mark';
import salPictogram from '@/assets/legal/anpc-sal.png';
import { Logo } from '@/components/brand/logo';
import { Button } from '@/components/ui/button';
import { SERVICE_PRICES } from '@/config/pricing';
import { formatPrice } from '@/i18n/format';
import { scrollAgainIfAlreadyThere } from '@/lib/scroll';
import { HOME_SECTION, type HomeSectionId } from './site-navigation';

type FooterLink =
  | { key: string; label: string; hash: HomeSectionId }
  | { key: string; label: string; to: '/listings'; transaction: 'sale' | 'rent' }
  | {
      key: string;
      label: string;
      to: '/login' | '/account' | '/check' | '/inspection' | '/publish' | '/partners';
    };

const LEGAL_LINKS = [
  { key: 'terms', to: '/terms', hash: undefined },
  { key: 'privacy', to: '/privacy', hash: undefined },
  { key: 'cookies', to: '/privacy', hash: 'cookies' },
] as const;

const ANPC_URL = 'https://reclamatiisal.anpc.ro';

const LEGAL_LINK_CLASS =
  'inline-flex min-h-touch items-center md:min-h-0 hover:text-on-inverse focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-focus-inverse focus-visible:outline-none';

const FOOTER_LINK_CLASS =
  'inline-flex min-h-touch items-center text-label font-normal md:min-h-0 text-on-inverse-bright transition-colors duration-(--duration-fast) hover:text-on-inverse focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-focus-inverse focus-visible:outline-none';

export function SiteFooter() {
  const { t } = useTranslation();
  const physicalPrice = formatPrice(
    SERVICE_PRICES.physical.amount,
    SERVICE_PRICES.physical.currency,
  );
  const smartCheckPrice = formatPrice(
    SERVICE_PRICES.smartCheck.amount,
    SERVICE_PRICES.smartCheck.currency,
  );

  const columns: { title: string; links: FooterLink[] }[] = [
    {
      title: t('site.footer.services.title'),
      links: [
        {
          key: 'physical',
          label: t('site.footer.services.physical', { price: physicalPrice }),
          to: '/inspection',
        },
        {
          key: 'smart-check',
          label: t('site.footer.services.smartCheck', { price: smartCheckPrice }),
          to: '/check',
        },
        {
          key: 'deliverables',
          label: t('site.footer.services.deliverables'),
          hash: HOME_SECTION.deliverables,
        },
        {
          key: 'consultation',
          label: t('site.footer.services.consultation'),
          hash: HOME_SECTION.pricing,
        },
        { key: 'pricing', label: t('site.footer.services.pricing'), hash: HOME_SECTION.pricing },
      ],
    },
    {
      title: t('site.footer.homes.title'),
      links: [
        {
          key: 'buy',
          label: t('site.footer.homes.buy'),
          to: '/listings',
          transaction: 'sale',
        },
        {
          key: 'rent',
          label: t('site.footer.homes.rent'),
          to: '/listings',
          transaction: 'rent',
        },
        {
          key: 'map',
          label: t('site.footer.homes.map'),
          to: '/listings',
          transaction: 'sale',
        },
        { key: 'publish', label: t('site.footer.homes.publish'), to: '/publish' },
      ],
    },
    {
      title: t('site.footer.account.title'),
      links: [
        { key: 'partner', label: t('site.footer.account.partner'), to: '/partners' },
        { key: 'portal', label: t('site.footer.account.portal'), to: '/partners' },
        {
          key: 'questions',
          label: t('site.footer.account.questions'),
          hash: HOME_SECTION.questions,
        },
      ],
    },
  ];

  return (
    <footer className="bg-surface-inverse text-on-inverse">
      <div className="page-wrap grid grid-cols-1 gap-10 pt-18 sm:grid-cols-2 lg:grid-cols-[1.6fr_repeat(3,1fr)]">
        <div className="flex flex-col gap-4 sm:col-span-2 lg:col-span-1">
          <Logo tone="inverse" size="md" />
          <p className="max-w-95 text-label leading-relaxed-copy font-normal text-on-inverse-muted">
            {t('site.footer.tagline')}
          </p>
          <div className="flex flex-wrap gap-2.5">
            <Button
              asChild
              variant="cta"
              shape="pill"
              className="gap-2 pr-4 pl-2.5 text-small font-extrabold focus-visible:ring-focus-inverse focus-visible:ring-offset-surface-inverse"
            >
              <Link to="/inspection">
                <BrandMark product="physical" size={22} />
                {t('site.footer.physicalCta')}
              </Link>
            </Button>
            <Button
              asChild
              variant="info"
              shape="pill"
              className="gap-2 pr-4 pl-2.5 text-small font-extrabold focus-visible:ring-focus-inverse focus-visible:ring-offset-surface-inverse"
            >
              <Link to="/check">
                <BrandMark product="smartcheck" tone="inverse" size={22} />
                {t('site.footer.smartCheckCta')}
              </Link>
            </Button>
          </div>
        </div>
        {columns.map((column) => (
          <nav key={column.title} aria-label={column.title} className="flex flex-col gap-1">
            <h2 className="mb-3.5 text-caption font-extrabold tracking-eyebrow text-cta uppercase">
              {column.title}
            </h2>
            <ul className="flex flex-col md:gap-2.5">
              {column.links.map((link) => (
                <li key={link.key}>
                  <Link
                    {...('transaction' in link
                      ? { to: link.to, search: { transaction: link.transaction } }
                      : 'to' in link
                        ? { to: link.to }
                        : { to: '/', hash: link.hash })}
                    className={FOOTER_LINK_CLASS}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="page-wrap mt-12 border-t border-on-inverse/14 pb-8">
        <div className="flex flex-col flex-wrap gap-x-6 gap-y-3 pt-6 text-caption text-on-inverse-faint sm:flex-row sm:justify-between">
          <div className="flex flex-col gap-1">
            <p>{t('site.footer.copyright', { year: new Date().getFullYear() })}</p>
            <p>{t('site.footer.legal.company')}</p>
            <a
              href={ANPC_URL}
              target="_blank"
              rel="noreferrer"
              className="mt-2 w-fit rounded-sm focus-visible:ring-3 focus-visible:ring-focus-inverse focus-visible:outline-none"
            >
              <img
                src={salPictogram}
                alt={t('site.footer.legal.complaints')}
                width={250}
                height={50}
                loading="lazy"
                className="h-12.5 w-62.5 rounded-sm bg-card object-contain"
              />
            </a>
          </div>
          <ul className="flex flex-wrap gap-x-5 md:gap-y-2">
            {LEGAL_LINKS.map(({ key, to, hash }) => (
              <li key={key}>
                <Link
                  to={to}
                  hash={hash}
                  onClick={(event) => {
                    scrollAgainIfAlreadyThere(event, to, hash);
                  }}
                  className={LEGAL_LINK_CLASS}
                >
                  {t(`site.footer.legal.${key}`)}
                </Link>
              </li>
            ))}
            <li>
              <a href={`mailto:${t('site.footer.email')}`} className={LEGAL_LINK_CLASS}>
                {t('site.footer.email')}
              </a>
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
