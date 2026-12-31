import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import {
  fetchGroupBySlugServer,
  fetchGroupShopServer,
  fetchShopBySlugServer,
} from './server-service';
import StoreHeader from './components/store-header';
import ClientStoreContent from './client-store-content';
import ShopUnavailable from './shop-unavailable';
import GroupStoreChooser from './components/group-store-chooser';
import PublicLoading from '@/components/public-loading';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{
    slug: string;
  }>;
  searchParams?: Promise<{
    escolher?: string | string[];
  }>;
}

// Slug de loja nunca tem ponto (a API gera com `parameterize`): é arquivo que não existe, não consultar a API
const isFileRequest = (slug: string) => slug.includes('.');

function buildShopMetadata(slug: string, shopData: any): Metadata {
  const defaultDescription = `Confira o catálogo completo da ${shopData.name}. Faça seus pedidos online de forma rápida e prática.`;
  return {
    title: `${shopData.name} - Catálogo Online`,
    description: defaultDescription,
    keywords: `${shopData.name}, delivery, cardápio, pedidos online`,
    openGraph: {
      title: `${shopData.name} - Catálogo Online`,
      description: defaultDescription,
      images: shopData.image_url ? [shopData.image_url] : [],
      url: `${process.env.NEXT_PUBLIC_SHOP_DOMAIN}/${slug}`,
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title: `${shopData.name} - Catálogo Online`,
      description: defaultDescription,
      images: shopData.image_url ? [shopData.image_url] : [],
    },
    robots: {
      index: true,
      follow: true,
    },
  };
}

// Generate metadata for SEO
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  if (isFileRequest(slug)) notFound();

  const groupResult = await fetchGroupBySlugServer(slug);

  if (groupResult.status === 'unavailable') {
    return { title: 'Loja Temporariamente Indisponível' };
  }

  if (groupResult.status === 'success') {
    const { group, published_shops: publishedShops } = groupResult.data;

    if (publishedShops.length === 1) {
      const shopResult = await fetchGroupShopServer(group.slug, publishedShops[0].slug);
      if (shopResult.status === 'success') {
        return buildShopMetadata(slug, shopResult.data.data.attributes);
      }
    }

    if (publishedShops.length >= 2) {
      const firstImage = publishedShops.find((s) => s.image_url)?.image_url;
      const description = `Escolha a unidade da ${group.name} da sua preferência e faça seu pedido online.`;
      return {
        title: `${group.name} - Escolha a loja`,
        description,
        openGraph: {
          title: `${group.name} - Escolha a loja`,
          description,
          images: firstImage ? [firstImage] : [],
          url: `${process.env.NEXT_PUBLIC_SHOP_DOMAIN}/${slug}`,
          type: 'website',
        },
        robots: { index: true, follow: true },
      };
    }
  }

  const legacyResult = await fetchShopBySlugServer(slug);
  if (legacyResult.status === 'unavailable') {
    return { title: 'Loja Temporariamente Indisponível' };
  }
  if (legacyResult.status === 'success') {
    return buildShopMetadata(slug, legacyResult.data.data.attributes);
  }

  return { title: 'Loja não encontrada' };
}

export default async function StoreCatalog({ params, searchParams }: Props) {
  const { slug } = await params;
  if (isFileRequest(slug)) notFound();

  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const escolherParam = resolvedSearchParams?.escolher;
  const forceChooser =
    escolherParam === '1' ||
    escolherParam === 'true' ||
    (Array.isArray(escolherParam) && (escolherParam.includes('1') || escolherParam.includes('true')));

  const groupResult = await fetchGroupBySlugServer(slug);

  if (groupResult.status === 'unavailable') {
    return <ShopUnavailable />;
  }

  if (groupResult.status === 'success') {
    const { group, published_shops: publishedShops } = groupResult.data;

    // Grupo com 2+ lojas publicadas: tela de escolha (ou redirecionamento automático para última loja lembrada)
    if (publishedShops.length >= 2) {
      return <GroupStoreChooser groupData={groupResult.data} forceChooser={forceChooser} />;
    }

    // Grupo com 1 loja publicada: abre direto o catálogo em /{grupo} exatamente como hoje
    if (publishedShops.length === 1) {
      const shopResult = await fetchGroupShopServer(group.slug, publishedShops[0].slug);

      if (shopResult.status === 'unavailable') {
        return <ShopUnavailable />;
      }

      if (shopResult.status === 'success') {
        const shopAttrs = shopResult.data.data.attributes;
        const bgColor = shopAttrs.background_color || undefined;

        return (
          <div
            className="min-h-screen"
            style={bgColor ? { backgroundColor: bgColor } : { backgroundColor: 'var(--background)' }}
          >
            <StoreHeader shop={shopResult.data.data} />
            <Suspense fallback={<PublicLoading />}>
              <ClientStoreContent shop={shopResult.data} />
            </Suspense>
          </div>
        );
      }
    }
  }

  // Fallback elegante para lojas pausadas/legadas via /customers/shops/:slug
  const result = await fetchShopBySlugServer(slug);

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
