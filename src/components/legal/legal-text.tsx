import type { ReactNode } from 'react';
import { Trans } from 'react-i18next';
import { TextLink } from '@/components/navigation/text-link';
import { textLinkVariants } from '@/components/navigation/text-link-variants';

type LegalTextProps = {
  text: string;
  opensNewTab?: boolean;
};

const ANPC_URL = 'https://reclamatiisal.anpc.ro';
const ANSPDCP_URL = 'https://www.dataprotection.ro';

export function LegalText({ text, opensNewTab = false }: LegalTextProps) {
  const target = opensNewTab ? '_blank' : undefined;

  return (
    <Trans
      defaults={text}
      components={{
        strong: <strong className="font-bold text-foreground" />,
        code: <code className="wrap-anywhere hyphens-none" />,
        terms: (
          <TextLink
            to="/terms"
            target={target}
            size="inherit"
            hitArea="inline"
            className="underline"
          />
        ),
        privacy: (
          <TextLink
            to="/privacy"
            target={target}
            size="inherit"
            hitArea="inline"
            className="underline"
          />
        ),
        anpc: <ExternalLink href={ANPC_URL} />,
        anspdcp: <ExternalLink href={ANSPDCP_URL} />,
      }}
    />
  );
}

type ExternalLinkProps = {
  href: string;
  children?: ReactNode;
};

function ExternalLink({ href, children }: ExternalLinkProps) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={textLinkVariants({ size: 'inherit', hitArea: 'inline', className: 'underline' })}
    >
      {children}
    </a>
  );
}
