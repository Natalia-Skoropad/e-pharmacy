import type { MetadataRoute } from 'next';
import { connection } from 'next/server';

import { getClientCanonicalSiteUrl } from '@/lib/constants/env';
import { buildClientSitemap } from '@/lib/seo/server';

import {
  INFO_DOCUMENTS,
  isInfoDocumentApproved,
} from '@/components/info/config';

//===================================================================

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Catalog API availability is a runtime dependency, not a build prerequisite.
  await connection();

  const report = await buildClientSitemap({
    siteUrl: getClientCanonicalSiteUrl(),

    approvedInfoPaths: INFO_DOCUMENTS.filter(isInfoDocumentApproved).map(
      (document) => document.path
    ),
  });

  return report.routes as MetadataRoute.Sitemap;
}
