import type { BrowserWindow, WebFrameMain } from "electron";
import { isTrustedOrigin } from "./permissions";

/**
 * Whether an IPC message came from the main window's own top-level frame,
 * showing the app's own origin on `port`. A subframe in the same window (an
 * iframe on another loopback origin, or any embedded page) shares the window's
 * webContents, so the webContents check alone would admit it; the frame and
 * origin checks keep the privileged channels to the app document itself.
 */
export function fromMainFrame(
  event: { sender: Electron.WebContents; senderFrame: WebFrameMain | null },
  win: BrowserWindow | null,
  port: number,
): boolean {
  if (win === null || win.isDestroyed()) return false;
  if (event.sender !== win.webContents) return false;
  const frame = event.senderFrame;
  if (frame === null) return false;
  return isSameFrame(frame, win.webContents.mainFrame) && isTrustedOrigin(frame.url, port);
}

/** The same frame, by wrapper identity or by its (process, routing) id pair,
 *  so the check does not depend on Electron reusing one JS wrapper per frame. */
function isSameFrame(a: WebFrameMain, b: WebFrameMain): boolean {
  if (a === b) return true;
  return typeof a.routingId === "number"
    && a.routingId === b.routingId
    && a.processId === b.processId;
}
