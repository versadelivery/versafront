import { ReactNode } from 'react';
import { notFound } from 'next/navigation';

// Slug de loja nunca tem ponto: é arquivo que não existe. O corte fica aqui, acima do
// loading.tsx, porque depois que a resposta começa a ser enviada o status já saiu 200.
export default async function SlugLayout({ children, params }: { children: ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (slug.includes('.')) notFound();
  return children;
}
