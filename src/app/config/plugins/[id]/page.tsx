"use client";

/**
 * Plugin detail: `/config/plugins/<pluginId>?device=<deviceId>`. Everything
 * on the page comes from that node's agent (`GET /api/plugins/{id}`), and
 * grants, revokes and removal go to the same node.
 */

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { PluginAgentClient } from "@/lib/agent/plugin-client";
import type { PluginAgentManifestDetail } from "@/lib/agent/plugin-client-types";
import { useNodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";
import { cn } from "@/lib/utils";
import { PluginSettingsSections } from "@/components/plugins/PluginSettingsSections";

type Tab = "overview" | "permissions";

export default function PluginDetailPage() {
  const params = useParams<{ id: string }>();
  const pluginId = params?.id ? decodeURIComponent(params.id) : undefined;
  const search = useSearchParams();
  const deviceId = search?.get("device") ?? null;
  // `?tab=permissions` opens a tab directly (the plugin card's "View
  // permissions" links here).
  const [tab, setTab] = useState<Tab>(
    search?.get("tab") === "permissions" ? "permissions" : "overview",
  );
  const [pendingRevoke, setPendingRevoke] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const t = useTranslations("plugins");
  const { toast } = useToast();
  const router = useRouter();

  const node = useNodeDirectAgent(deviceId);
  const client = useMemo(
    () => (node ? new PluginAgentClient(node.agentUrl, node.apiKey ?? "") : null),
    [node],
  );
  const [detail, setDetail] = useState<PluginAgentManifestDetail | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");

  const load = useCallback(async () => {
    if (!client || !pluginId) {
      setState("missing");
      return;
    }
    try {
      setDetail(await client.get(pluginId));
      setState("ready");
    } catch {
      setState("missing");
    }
  }, [client, pluginId]);

  useEffect(() => {
    void load();
  }, [load]);

  const apply = async (action: (c: PluginAgentClient) => Promise<unknown>): Promise<boolean> => {
    if (!client) {
      toast(t("needsNodeAgent"), "error");
      return false;
    }
    try {
      await action(client);
      return true;
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
      return false;
    }
  };

  if (state === "loading") {
    return <p className="p-4 text-sm text-text-tertiary">{t("detail.loading")}</p>;
  }
  if (!detail || !pluginId) {
    return (
      <div className="p-4 text-sm text-text-tertiary">
        <p>{t("detail.notFound")}</p>
        <Link href="/config/plugins" className="text-accent-primary underline">
          {t("detail.back")}
        </Link>
      </div>
    );
  }

  const { install, manifest } = detail;

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4">
      <Link
        href="/config/plugins"
        className="inline-flex items-center gap-1 text-xs text-text-tertiary hover:text-text-primary"
      >
        <ArrowLeft className="h-3 w-3" /> {t("detail.back")}
      </Link>

      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-lg font-semibold text-text-primary">{manifest.name}</h1>
            <span className="text-xs text-text-tertiary">v{install.version}</span>
          </div>
          <code className="text-xs text-text-tertiary">{install.plugin_id}</code>
        </div>
        <Button
          variant="danger"
          size="sm"
          icon={<Trash2 className="h-3 w-3" />}
          onClick={() => setConfirmRemove(true)}
        >
          {t("removeConfirmAction")}
        </Button>
      </header>

      <nav className="flex gap-1 border-b border-border-default" aria-label={t("detail.tabsLabel")}>
        {(["overview", "permissions"] as const).map((id) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={cn(
              "border-b-2 px-3 py-2 text-sm",
              tab === id
                ? "border-accent-primary text-text-primary"
                : "border-transparent text-text-tertiary hover:text-text-primary",
            )}
          >
            {t(`detail.tab.${id}`)}
          </button>
        ))}
      </nav>

      {tab === "overview" && (
        <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
            <Field label={t("detail.field.status")} value={install.status} capitalize />
            {install.failure_reason && (
              <Field label={t("detail.field.failureReason")} value={install.failure_reason} mono />
            )}
            <Field label={t("detail.field.source")} value={install.source} capitalize />
            {install.signer_id && <Field label={t("detail.field.signer")} value={install.signer_id} mono />}
            <Field label={t("detail.field.halves")} value={manifest.halves.join(", ")} capitalize />
            <Field
              label={t("detail.field.installed")}
              value={new Date(install.installed_at).toLocaleString()}
            />
            {install.enabled_at && (
              <Field
                label={t("detail.field.enabled")}
                value={new Date(install.enabled_at).toLocaleString()}
              />
            )}
            <Field
              label={t("detail.field.manifestHash")}
              value={install.manifest_hash.slice(0, 16) + "..."}
              mono
            />
          </dl>
          <PluginSettingsSections deviceId={deviceId} pluginId={install.plugin_id} />
        </>
      )}

      {tab === "permissions" && (
        <ul className="divide-y divide-border-default rounded-md border border-border-default">
          {manifest.permissions.length === 0 ? (
            <li className="px-3 py-3 text-xs text-text-tertiary">{t("detail.noPermissions")}</li>
          ) : (
            manifest.permissions.map((perm) => {
              const granted = install.permissions[perm.id]?.granted ?? false;
              return (
                <li key={perm.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div className="min-w-0">
                    <code className="font-mono text-sm text-text-primary">{perm.id}</code>
                    {perm.required && (
                      <span className="ml-2 rounded bg-bg-tertiary px-1.5 py-0.5 text-[10px] uppercase text-text-tertiary">
                        {t("detail.required")}
                      </span>
                    )}
                  </div>
                  <Button
                    variant={granted ? "secondary" : "primary"}
                    size="sm"
                    onClick={async () => {
                      if (granted) {
                        setPendingRevoke(perm.id);
                      } else if (await apply((c) => c.grant(install.plugin_id, perm.id))) {
                        await load();
                      }
                    }}
                  >
                    {granted ? t("revokePermission") : t("detail.grant")}
                  </Button>
                </li>
              );
            })
          )}
        </ul>
      )}

      <ConfirmDialog
        open={!!pendingRevoke}
        title={t("revokeConfirmTitle")}
        message={t("revokeConfirmMessage", { permission: pendingRevoke ?? "" })}
        variant="danger"
        confirmLabel={t("revokePermission")}
        onConfirm={async () => {
          if (!pendingRevoke) return;
          const permissionId = pendingRevoke;
          setPendingRevoke(null);
          if (await apply((c) => c.revoke(install.plugin_id, permissionId))) {
            toast(t("revokeSuccess"), "success");
            await load();
          }
        }}
        onCancel={() => setPendingRevoke(null)}
      />

      <ConfirmDialog
        open={confirmRemove}
        title={t("removeConfirmTitle")}
        message={t("removeConfirmMessage", { name: manifest.name })}
        variant="danger"
        confirmLabel={t("removeConfirmAction")}
        onConfirm={async () => {
          setConfirmRemove(false);
          if (await apply((c) => c.remove(install.plugin_id))) router.push("/config/plugins");
        }}
        onCancel={() => setConfirmRemove(false)}
      />
    </div>
  );
}

function Field({
  label,
  value,
  mono,
  capitalize,
}: {
  label: string;
  value: string;
  mono?: boolean;
  capitalize?: boolean;
}) {
  return (
    <div>
      <dt className="text-text-tertiary">{label}</dt>
      <dd className={cn("text-text-primary", mono && "font-mono", capitalize && "capitalize")}>
        {value}
      </dd>
    </div>
  );
}
