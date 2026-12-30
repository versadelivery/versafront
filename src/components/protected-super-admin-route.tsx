"use client";

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getSuperAdminToken } from '@/lib/auth';
import { Suspense } from 'react';
import { LoadingState } from '@/components/super-admin/ui';

const ProtectedSuperAdminRoute = ({ children }: { children: React.ReactNode }) => {
  const router = useRouter();
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);

  useEffect(() => {
    const token = getSuperAdminToken();
    setIsAuthenticated(!!token);
    if (!token) {
      router.push('/super-admin/login');
    }
  }, [router]);

  if (isAuthenticated === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF9F7]"><LoadingState /></div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  return (
    <Suspense fallback={
      <div className="flex min-h-screen items-center justify-center bg-[#FAF9F7]"><LoadingState /></div>
    }>
      {children}
    </Suspense>
  );
};

export default ProtectedSuperAdminRoute;