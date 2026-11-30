"use client";

/**
 * @module cockpit/flight/FixLinkButton
 * @description The button styles the alert centre's rows and fixes share, and
 * a fix that navigates drawn as one of those buttons.
 *
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import Link from "next/link";

/** Where a fix navigates: the page, and what to set up before going there. */
export interface FixLink {
  href: string;
  onFollow?: () => void;
}

const BTN = "fs-hit min-h-[48px] rounded px-3 text-xs";
export const BTN_SECONDARY = `${BTN} border border-white/15 bg-white/10 hover:bg-white/15`;
export const BTN_PRIMARY = `${BTN} border border-white/20 bg-white/20 font-semibold hover:bg-white/25`;
export const DIM = "opacity-70";

/** A fix that navigates: a link styled as a button. */
export function FixLinkButton({ to, primary, testId, children }: { to: FixLink; primary?: boolean; testId?: string; children: ReactNode }) {
  return (
    <Link
      href={to.href}
      onClick={to.onFollow}
      className={`${primary ? BTN_PRIMARY : BTN_SECONDARY} inline-flex items-center`}
      data-testid={testId}
    >
      {children}
    </Link>
  );
}
