'use client';

import { Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';

import { Container } from '@e-pharmacy/ui/layout';
import { PageLoader } from '@e-pharmacy/ui/status-pages';

import { PharmacyProductRequestStatisticsProvider } from '@/providers/PharmacyProductRequestStatisticsProvider';
import { PharmacyProfileProvider } from '@/providers/PharmacyProfileProvider';

import {
  PharmacySelectionProvider,
  usePharmacySelection,
} from '@/providers/PharmacySelectionProvider';

import { getPharmacyBreadcrumbsByPathname } from '@/lib/layout/breadcrumbs';
import { subscribeToPharmacyBreadcrumbLabels } from '@/lib/layout/breadcrumb-label-event';

import { PharmacyProtectedRoute } from '@/components/auth/PharmacyProtectedRoute';
import { PharmacyHeader } from '@/components/layout/PharmacyHeader';
import { PharmacySidebar } from '@/components/layout/PharmacySidebar';
import { DashboardShellSkeleton } from '@/components/layout/PharmacyShell/DashboardShellSkeleton';

import { PharmacyCabinetBoundary } from './PharmacyCabinetBoundary';
import { ExplicitOrderPharmacyScope } from './ExplicitOrderPharmacyScope';

import {
  getServerSidebarCollapsedSnapshot,
  getSidebarCollapsedSnapshot,
  subscribeToSidebarCollapsed,
  updateSidebarCollapsed,
} from './sidebar-collapsed-preference';

import css from './PharmacyShell.module.css';

//===================================================================

type BreadcrumbOverride = {
  pathname: string;
  label: string;
};

//===================================================================

type PharmacyShellProps = Readonly<{
  children: React.ReactNode;
}>;

//===================================================================

function PharmacyShellContent({ children }: PharmacyShellProps) {
  return (
    <PharmacySelectionProvider>
      <PharmacyShellWorkspace>{children}</PharmacyShellWorkspace>
    </PharmacySelectionProvider>
  );
}

//===================================================================

function PharmacyShellWorkspace({ children }: PharmacyShellProps) {
  const { selectedId } = usePharmacySelection();
  const pathname = usePathname();

  const [breadcrumbOverride, setBreadcrumbOverride] =
    useState<BreadcrumbOverride | null>(null);

  const isSidebarCollapsed = useSyncExternalStore(
    subscribeToSidebarCollapsed,
    getSidebarCollapsedSnapshot,
    getServerSidebarCollapsedSnapshot
  );

  const currentDetailLabel =
    breadcrumbOverride?.pathname === pathname
      ? breadcrumbOverride.label
      : undefined;

  const breadcrumbs = getPharmacyBreadcrumbsByPathname(
    pathname,
    currentDetailLabel
  );

  useEffect(() => {
    return subscribeToPharmacyBreadcrumbLabels((detail) => {
      setBreadcrumbOverride({
        pathname: detail.pathname,
        label: detail.label,
      });
    });
  }, []);

  const toggleSidebar = () => {
    updateSidebarCollapsed(!isSidebarCollapsed);
  };

  return (
    <PharmacyProtectedRoute>
      <PharmacyProductRequestStatisticsProvider>
        <PharmacyProfileProvider
          key={selectedId ?? 'unselected'}
          enabled={Boolean(selectedId)}
        >
          <div className={css.shell}>
            <Container className={css.container}>
              <div
                className={clsx(
                  css.layout,
                  isSidebarCollapsed && css.layoutCollapsed
                )}
              >
                <PharmacySidebar
                  isCollapsed={isSidebarCollapsed}
                  onToggleCollapsed={toggleSidebar}
                />

                <div className={css.workspace}>
                  <PharmacyHeader breadcrumbs={breadcrumbs} />

                  <div className={css.content}>
                    <ExplicitOrderPharmacyScope>
                      <PharmacyCabinetBoundary>
                        {children}
                      </PharmacyCabinetBoundary>
                    </ExplicitOrderPharmacyScope>
                  </div>
                </div>
              </div>
            </Container>
          </div>
        </PharmacyProfileProvider>
      </PharmacyProductRequestStatisticsProvider>
    </PharmacyProtectedRoute>
  );
}

//===================================================================

export function PharmacyShell({ children }: PharmacyShellProps) {
  const pathname = usePathname();
  const dashboard = /^\/pharmacy\/dashboard(?:\/|$)/.test(pathname);

  return (
    <Suspense
      fallback={
        dashboard ? (
          <DashboardShellSkeleton />
        ) : (
          <PageLoader label="Loading pharmacy cabinet..." />
        )
      }
    >
      <PharmacyShellContent>{children}</PharmacyShellContent>
    </Suspense>
  );
}
