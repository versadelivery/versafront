"use client";

import { Button } from "@/components/ui/button";
import { LogOut, User, LayoutDashboard, Store, DollarSign, UserPlus } from "lucide-react";
import { useRouter, usePathname } from "next/navigation";
import { removeSuperAdminToken } from "@/lib/auth";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import Image from "next/image";
import logo_inline from "@/public/logo/logo-inline-black.svg";
import favicon from "@/public/logo/favicon.svg";
import Link from "next/link";
import { cn } from "@/lib/utils";

export function SuperAdminHeader() {
  const router = useRouter();
  const pathname = usePathname();

  const handleSignOut = () => {
    removeSuperAdminToken();
    router.push("/super-admin/login");
  };

  const navItems = [
    { href: "/super-admin", label: "Dashboard", icon: LayoutDashboard },
    { href: "/super-admin/merchants", label: "Lojas", icon: Store },
    { href: "/super-admin/billing", label: "Cobranças", icon: DollarSign },
    { href: "/super-admin/commissions", label: "Indicações", icon: UserPlus },
  ];

  return (
    <header className="bg-white border-b border-[#E5E2DD]">
      <div className="w-full mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap lg:flex-nowrap items-center justify-between lg:gap-6">
          <div className="flex h-18 items-center">
            <Link href="/super-admin" className="md:hidden">
              <Image src={favicon} alt="Início" width={110} height={110} />
            </Link>
            <Link href="/super-admin" className="hidden md:block">
              <Image src={logo_inline} alt="Início" width={210} height={66} />
            </Link>
          </div>

          {/* Uma nav só: desce para a segunda linha abaixo de lg. */}
          <nav aria-label="Super Admin" className="order-last grid w-full grid-cols-4 gap-1 pb-2 lg:order-none lg:mr-auto lg:flex lg:w-auto lg:pb-0">
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 flex-col items-center justify-center gap-1 rounded-md px-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-[#FAF9F7] hover:text-gray-900 lg:min-h-10 lg:flex-row lg:gap-2 lg:px-3 lg:text-sm",
                    active && "bg-[#F0EFEB] text-gray-900"
                  )}
                >
                  <item.icon className={cn("h-4 w-4", active && "text-primary")} />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex h-18 items-center gap-5">
            <div className="flex items-center gap-3">
              <Avatar className="h-10 w-10">
                <AvatarFallback className="bg-[#F0EFEB] text-muted-foreground">
                  <User className="h-5 w-5" />
                </AvatarFallback>
              </Avatar>
              <div className="hidden md:block">
                <p className="text-sm font-semibold text-gray-900">Super Admin</p>
              </div>
            </div>
            <Button
              variant="outline"
              size="icon"
              onClick={handleSignOut}
              aria-label="Sair"
              title="Sair"
              className="h-10 w-10 rounded-md border-[#E5E2DD] text-muted-foreground hover:text-destructive hover:border-red-400 transition-colors cursor-pointer"
            >
              <LogOut className="h-4.5 w-4.5" />
            </Button>
          </div>
        </div>
      </div>
    </header>
  );
}
