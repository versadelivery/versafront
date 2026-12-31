import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { fetchGroupShopServer } from '../server-service';
import StoreHeader from '../components/store-header';
import ClientStoreContent from '../client-store-content';
import ShopUnavailable from '../shop-unavailable';
import { storePath } from '@/lib/store-path';
import PublicLoading from '@/components/public-loading';

export const dynamic = 'force-dynamic';

// Slug de grupo ou loja nunca tem ponto: é arquivo que não existe, não consultar a API
const isFileRequest = (segment: string) => segment.includes('.');

interface Props {
  params: Promise<{
    slug: string;
    shopSlug: string;
  }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, shopSlug } = await params;
  if (isFileRequest(slug) || isFileRequest(shopSlug)) notFound();
  const result = await fetchGroupShopServer(slug, shopSlug);

  if (result.status === 'unavailable') {
    return { title: 'Loja Temporariamente Indisponível' };
  }

  if (result.status !== 'success') {
    return { title: 'Loja não encontrada' };
  }

  const shopData = result.data.data.attributes as any;
  const groupName = shopData.group_name;
  const displayTitle = groupName && groupName !== shopData.name
    ? `${shopData.name} · ${groupName} - Catálogo Online`
    : `${shopData.name} - Catálogo Online`;
  const defaultDescription = `Confira o catálogo completo da ${shopData.name}. Faça seus pedidos online de forma rápida e prática.`;

  return {
    title: displayTitle,
    description: defaultDescription,
    keywords: `${shopData.name}, ${groupName || ''}, delivery, cardápio, pedidos online`,
    openGraph: {
      title: displayTitle,
      description: defaultDescription,
      images: shopData.image_url ? [shopData.image_url] : [],
      url: `${process.env.NEXT_PUBLIC_SHOP_DOMAIN}${storePath(slug, shopSlug, true)}`,
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title: displayTitle,
      description: defaultDescription,
      images: shopData.image_url ? [shopData.image_url] : [],
    },
    robots: {
      index: true,
      follow: true,
    },
  };
}

export default async function GroupShopCatalogPage({ params }: Props) {
  const { slug, shopSlug } = await params;
  if (isFileRequest(slug) || isFileRequest(shopSlug)) notFound();
  const result = await fetchGroupShopServer(slug, shopSlug);

  if (result.status === 'unavailable') {
    return <ShopUnavailable />;
  }

  if (result.status !== 'success') {
    notFound();
  }

  const shopAttrs = result.data.data.attributes;
  const bgColor = shopAttrs.background_color || undefined;

  return (
    <div
      className="min-h-screen"
      style={bgColor ? { backgroundColor: bgColor } : { backgroundColor: 'var(--background)' }}
    >
      <StoreHeader shop={result.data.data} />
      <Suspense fallback={<PublicLoading />}>
        <ClientStoreContent shop={result.data} />
      </Suspense>
    </div>
  );
}
