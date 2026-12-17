import type { Metadata } from "next";
import "./globals.css";
import { CommandShell } from "@/components/layout/CommandShell";
import { ToastProvider } from "@/components/ui/toast";
import { LocaleProvider } from "@/components/layout/LocaleProvider";
import { Analytics } from "@/components/analytics/Analytics";
import { LocalStoreHydrator } from "@/components/history/LocalStoreHydrator";
import { StorageFailureAlerts } from "@/components/history/StorageFailureAlerts";
import { PluginLifecycleUiHost } from "@/components/plugins/install-dialog/use-plugin-lifecycle-ui";
import { ServiceWorkerRegistrar } from "@/components/shell/ServiceWorkerRegistrar";

// Force all pages to render dynamically (no static prerendering). This app is
// a fully interactive GCS: every page reads client-side state (Zustand stores,
// IndexedDB, browser APIs) that does not exist during a static build.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ADOS Mission Control",
  description: "Open-source Ground Control Station by Altnautica",
  icons: {
    icon: "/favicon.svg",
    apple: "/apple-touch-icon.png",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="h-dvh overflow-hidden bg-bg-primary text-text-primary font-body">
        <LocaleProvider>
          <ToastProvider>
            <StorageFailureAlerts />
            <PluginLifecycleUiHost />
            <CommandShell>{children}</CommandShell>
          </ToastProvider>
        </LocaleProvider>
        <LocalStoreHydrator />
        <Analytics />
        <ServiceWorkerRegistrar />
      </body>
    </html>
  );
}
