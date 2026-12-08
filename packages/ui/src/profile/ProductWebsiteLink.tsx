import { ExternalLink } from 'lucide-react';

import { LinkButton } from '../navigation/LinkButton';

import css from './Profile.module.css';

//===================================================================

export function ProductWebsiteLink({
  href,
}: Readonly<{ href?: string | null }>) {
  if (!href) return null;

  return (
    <LinkButton
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      variant="primary"
      size="sm"
      iconLeft={<ExternalLink size={17} aria-hidden="true" />}
      className={css.productWebsiteLink}
    >
      View product on website
    </LinkButton>
  );
}
