import { MetadataRoute } from 'next';
import { getAllShopEntries } from './(public)/[slug]/server-service';
import { storePath } from '@/lib/store-path';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = 'https://www.versadelivery.com.br';

  try {
    const entries = await getAllShopEntries();
    const groupsMap = new Map<string, typeof entries>();

    entries.forEach((entry) => {
      const list = groupsMap.get(entry.groupSlug) ?? [];
      list.push(entry);
      groupsMap.set(entry.groupSlug, list);
    });

    const shopPages: MetadataRoute.Sitemap = [];
    const seenUrls = new Set<string>([baseUrl]);

    groupsMap.forEach((groupShops, groupSlug) => {
      const latestUpdate = groupShops
        .map((s) => (s.updatedAt ? new Date(s.updatedAt) : null))
        .filter((d): d is Date => Boolean(d && !Number.isNaN(d.getTime())))
        .sort((a, b) => b.getTime() - a.getTime())[0] ?? new Date();

      const groupUrl = `${baseUrl}${storePath(groupSlug, null, false)}`;
      if (!seenUrls.has(groupUrl)) {
        seenUrls.add(groupUrl);
        shopPages.push({
          url: groupUrl,
          lastModified: latestUpdate,
          changeFrequency: 'daily',
          priority: 0.8,
        });
      }

      const isMultiShopGroup = groupShops.length >= 2;
      groupShops.forEach((shop) => {
        if (!isMultiShopGroup && shop.slug === groupSlug) return;
        const branchUrl = `${baseUrl}${storePath(groupSlug, shop.slug, true)}`;
        if (seenUrls.has(branchUrl)) return;
        seenUrls.add(branchUrl);
        shopPages.push({
          url: branchUrl,
          lastModified: shop.updatedAt ? new Date(shop.updatedAt) : latestUpdate,
          changeFrequency: 'daily',
          priority: 0.8,
        });
      });
    });

    return [
      {
        url: baseUrl,
        lastModified: new Date(),
        changeFrequency: 'yearly',
        priority: 1,
      },
      ...shopPages,
    ];
  } catch (error) {
    console.error('Error generating sitemap:', error);

    // Return basic sitemap if there's an error
    return [
      {
        url: baseUrl,
        lastModified: new Date(),
        changeFrequency: 'yearly',
        priority: 1,
      },
    ];
  }
}
