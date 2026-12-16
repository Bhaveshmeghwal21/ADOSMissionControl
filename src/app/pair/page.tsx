"use client";

/**
 * @module pair/page
 * @description Deep-link entry for adding an ADOS node.
 * - `?host=<lan host or base URL>` and `?url=<https tailnet address>` hand the
 *   target to the shell's Add-a-node dialog, which opens on the matching tab
 *   and probes it.
 * - `#import=<payload>` is a "Share node" link: the node is probed with the
 *   key it carries and saved to this browser. The fragment is cleared as soon
 *   as it is read, so the key does not linger in the address bar or history.
 * - A bare `/pair` opens the pairing body directly.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PairingDialog } from "@/components/command/PairingDialog";
import { ImportNodeDialog } from "@/components/command/pairing/ImportNodeDialog";
import { usePairDialogStore } from "@/stores/pair-dialog-store";
import { parseShareFragment, type SharedNode } from "@/lib/nodes/share-link";

export default function PairDeepLinkPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const target = searchParams.get("url") || searchParams.get("host") || null;
  const [open, setOpen] = useState(true);
  // Read once on the client. The server has no fragment and renders the
  // pairing branch; both branches render only a modal, which stays empty
  // until hydration, so the markup matches either way.
  const [shared] = useState<SharedNode | null>(() =>
    typeof window === "undefined" ? null : parseShareFragment(window.location.hash),
  );

  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }, []);

  const handedOffRef = useRef(false);
  useEffect(() => {
    if (shared || !target || handedOffRef.current) return;
    handedOffRef.current = true;
    usePairDialogStore.getState().openDialog(target);
    router.replace("/");
  }, [shared, target, router]);

  const finishImport = useCallback(() => router.push("/"), [router]);

  if (target && !shared) return null;

  // After a pair or a close, route the operator to the dashboard.
  function leave() {
    setOpen(false);
    router.push("/");
  }

  return (
    <main className="flex h-full items-center justify-center bg-bg-primary text-text-primary">
      {shared ? (
        <ImportNodeDialog shared={shared} onDone={finishImport} />
      ) : (
        <PairingDialog open={open} onClose={leave} onPaired={leave} />
      )}
    </main>
  );
}
