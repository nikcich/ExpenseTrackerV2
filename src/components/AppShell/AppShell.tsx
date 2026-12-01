import type { ReactNode } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { Overlays } from "@/Overlays";
import { Toaster } from "@/components/ui/toaster";
import { SideNav } from "@/components/SideNav/SideNav";
import { useGlobalShortcuts } from "@/hooks/useGlobalShortcuts";
import { useIsMobile } from "@/hooks/useIsMobile";
import { ErrorFallback } from "./ErrorFallback";
import { MockBanner } from "./MockBanner";
import { LegacyDataBanner } from "@/components/LegacyDataBanner/LegacyDataBanner";
import { MobileTabBar } from "./MobileTabBar";
import styles from "./AppShell.module.scss";

const Page = ({ children }: { children: ReactNode }) => (
  <ErrorBoundary FallbackComponent={ErrorFallback}>{children}</ErrorBoundary>
);

const DesktopShell = ({ children }: { children: ReactNode }) => (
  <div className={styles.desktop}>
    <SideNav />
    <div className={styles.desktopMain}>
      <MockBanner />
      <LegacyDataBanner />
      <div className={styles.content}>
        <Page>{children}</Page>
      </div>
    </div>
  </div>
);

const MobileShell = ({ children }: { children: ReactNode }) => (
  <div className={styles.mobile}>
    <MockBanner />
    <LegacyDataBanner />
    <div className={styles.content}>
      <Page>{children}</Page>
    </div>
    <MobileTabBar />
  </div>
);

export const AppShell = ({ children }: { children: ReactNode }) => {
  useGlobalShortcuts();
  const isMobile = useIsMobile();

  return (
    <>
      <Overlays />
      <Toaster />
      {isMobile ? <MobileShell>{children}</MobileShell> : <DesktopShell>{children}</DesktopShell>}
    </>
  );
};
