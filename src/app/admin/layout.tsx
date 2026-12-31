"use client";

import { Loader2 } from "lucide-react";
import { Header } from "@/components/admin/header";
import { ConnectorUpdateBanner } from "@/components/admin/connector-update-banner";
import { UnprintedOrdersBanner } from "@/components/admin/unprinted-orders-banner";
import Footer from "@/components/landing/footer";
import { SaveBarProvider } from "@/components/admin/save-bar";
import ProtectedRoute from "@/components/protected-route";
import { useActiveShop } from "@/contexts/active-shop-context";

export default function CatalogLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { activeShopId, isShopReady } = useActiveShop();
  const shopKey = activeShopId ?? "default";

  return (
    <ProtectedRoute>
      <div className="flex flex-col min-h-screen bg-white">
        <Header />
        {isShopReady ? (
          <>
            <ConnectorUpdateBanner key={`connector-${shopKey}`} />
            <UnprintedOrdersBanner key={`unprinted-${shopKey}`} />
            <main key={shopKey} className="flex-1">
              <SaveBarProvider>{children}</SaveBarProvider>
            </main>
          </>
        ) : (
          <main className="flex-1 flex items-center justify-center bg-[#FAF9F7]">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </main>
        )}
        <Footer />
      </div>
    </ProtectedRoute>
  );
}
