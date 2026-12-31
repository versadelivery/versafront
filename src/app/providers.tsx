'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React, { ReactNode, useState } from 'react';
import { AuthProvider } from '@/contexts/auth-context';
import { ActiveShopProvider } from '@/contexts/active-shop-context';
import { CartProvider } from '@/contexts/CartContext';
import AudioUnlocker from '@/components/AudioUnlocker';

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ActiveShopProvider>
          <CartProvider>
            <AudioUnlocker />
            {children}
          </CartProvider>
        </ActiveShopProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
