"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AppHeader } from "@/components/layout/app-header";
import { NetworkStatus } from "@/components/layout/network-status";
import { SiteFooter } from "@/components/layout/site-footer";
import { analytics } from "@/lib/analytics";

export function AppChrome({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname();
  const isWorkspace = pathname.startsWith("/app");

  useEffect(() => {
    analytics.track({ name: "page_view", props: { path: pathname } });
  }, [pathname]);

  return (
    <>
      <NetworkStatus />
      <AppHeader />
      {children}
      {!isWorkspace ? <SiteFooter /> : null}
    </>
  );
}
