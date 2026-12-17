"use client";

/**
 * @module UsbRadioPreset
 * @description On the desktop app with a USB radio bundled: a one-click
 * "USB radio (local)" setting for the UDP connection, which listens where the
 * app's ground link sends the vehicle's MAVLink, plus whether the radio
 * driver and the ground link are running, and a bind with a drone over the
 * radio (the drone in its bind window). Renders nothing elsewhere.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Radio } from "lucide-react";
import type { NetEndpointValue } from "@/components/connect/NetEndpointPanel";
import type { ElectronBindResult, ElectronRadioStatus } from "@/types/electron";

const STATUS_POLL_MS = 2000;

export function UsbRadioPreset({
  onUse,
}: {
  onUse: (value: NetEndpointValue) => void;
}) {
  const t = useTranslations("connect");
  const [status, setStatus] = useState<ElectronRadioStatus | null>(null);
  const [bind, setBind] = useState<"idle" | "binding" | ElectronBindResult>(
    "idle",
  );

  useEffect(() => {
    const radio =
      typeof window === "undefined" ? undefined : window.electronAPI?.radio;
    if (!radio) return;
    let live = true;
    const read = () =>
      radio.status().then(
        (s) => live && setStatus(s),
        () => live && setStatus(null),
      );
    void read();
    const timer = setInterval(read, STATUS_POLL_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);

  if (!status?.bundled) return null;
  const running =
    status.sidecars.length > 0 && status.sidecars.every((s) => s.running);
  const startBind = () => {
    const radio = window.electronAPI?.radio;
    if (!radio) return;
    setBind("binding");
    radio
      .bind()
      .then(setBind, (err: unknown) =>
        setBind({
          paired: false,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
  };
  return (
    <div className="mb-3 flex flex-col gap-1 rounded border border-border-default bg-bg-secondary/40 p-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <Radio size={14} className="text-text-secondary" aria-hidden />
          <span className="text-text-primary">{t("usbRadio")}</span>
          <span
            className={running ? "text-status-success" : "text-status-warning"}
          >
            {running ? t("usbRadioRunning") : t("usbRadioStarting")}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="rounded border border-border-default px-2 py-0.5 text-xs text-text-primary hover:bg-bg-tertiary disabled:opacity-50"
            disabled={bind === "binding"}
            onClick={startBind}
          >
            {bind === "binding" ? t("usbRadioBinding") : t("usbRadioBind")}
          </button>
          <button
            type="button"
            className="rounded border border-border-default px-2 py-0.5 text-xs text-text-primary hover:bg-bg-tertiary"
            onClick={() =>
              onUse({
                host: status.mavlink.host,
                port: status.mavlink.port,
                mode: "listen",
              })
            }
          >
            {t("usbRadioUse")}
          </button>
        </div>
      </div>
      {bind === "binding" ? (
        <p className="text-xs text-text-secondary">{t("usbRadioBindHint")}</p>
      ) : bind !== "idle" && bind.paired ? (
        <p className="text-xs text-status-success">{t("usbRadioPaired")}</p>
      ) : bind !== "idle" ? (
        <p className="text-xs text-status-error">
          {t("usbRadioBindFailed", { error: bind.error ?? "" })}
        </p>
      ) : null}
    </div>
  );
}
