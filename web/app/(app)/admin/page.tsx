"use client";

import { useQuery } from "@tanstack/react-query";
import * as React from "react";
import { AppPage, PageTitle } from "@/components/layout/app-page";
import { Badge } from "@/components/ui/badge";
import { TabPanel, Tabs } from "@/components/ui/tabs";
import {
  AdminGuard,
  adminKeys,
  getPendingUsers,
  PeopleTab,
  SignInTab,
} from "@/features/admin";

export default function AdminPage() {
  return (
    <AdminGuard>
      <AdminPageContent />
    </AdminGuard>
  );
}

function AdminPageContent() {
  const [tab, setTab] = React.useState<"people" | "signin">("people");
  const pending = useQuery({
    queryKey: adminKeys.pendingUsers,
    queryFn: getPendingUsers,
  });
  const waitingCount = pending.data?.length ?? 0;

  return (
    <AppPage
      title={<PageTitle>Admin</PageTitle>}
      actions={
        <span className="text-meta text-muted-foreground tabular-nums">
          Bordo {import.meta.env.VITE_APP_VERSION}
        </span>
      }
      scrollKey="admin"
    >
      <div className="grid gap-4 pb-10">
        <Tabs
          aria-label="Admin"
          panelId="admin-panel"
          value={tab}
          onValueChange={setTab}
          tabs={[
            {
              value: "people",
              label: (
                <>
                  People
                  {waitingCount > 0 && (
                    <Badge tone="warn">
                      {waitingCount}
                      <span className="sr-only"> waiting</span>
                    </Badge>
                  )}
                </>
              ),
            },
            { value: "signin", label: "Sign-in" },
          ]}
        />
        <TabPanel id="admin-panel" labelledBy={`admin-panel-tab-${tab}`}>
          <PeopleTab hidden={tab !== "people"} />
          <SignInTab hidden={tab !== "signin"} />
        </TabPanel>
      </div>
    </AppPage>
  );
}
