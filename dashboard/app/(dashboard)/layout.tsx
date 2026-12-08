import { Suspense } from "react";
import { SidebarNav } from "@/components/shell/sidebar";
import { SidebarWithCounts } from "@/components/shell/sidebar-data";

export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="app">
      <Suspense fallback={<SidebarNav />}>
        <SidebarWithCounts />
      </Suspense>
      <main className="main">{children}</main>
    </div>
  );
}
