"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { OFFLINE_REASON } from "../lib/backend";

/**
 * Blurs a control that needs the AWS backend and stops it being used, rather
 * than removing it: the button stays where people expect it, visibly out of
 * action. Hidden from assistive tech, which gets the reason instead.
 */
export function OfflineBlur({
  children,
  reason = OFFLINE_REASON,
  className = "",
}: {
  children: ReactNode;
  reason?: string;
  className?: string;
}) {
  return (
    <span className={`relative inline-flex cursor-not-allowed ${className}`} title={reason}>
      <span
        aria-hidden
        className="pointer-events-none select-none opacity-50 blur-[1.5px] saturate-50"
      >
        {children}
      </span>
      <span className="sr-only">{reason}</span>
    </span>
  );
}

/** A full-page stand-in for the screens that have nothing to show offline. */
export function OfflineNotice({ what }: { what: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-12">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <h1 className="text-lg font-semibold text-[#0F2D52]">{what} is offline</h1>
        <p className="mt-2 text-sm text-slate-600">
          The AWS backend this page needs is unavailable, so signing in and stored data
          don&apos;t work at the moment. The GPA calculator runs entirely in the browser and
          needs no account.
        </p>
        <Link
          href="/calculator"
          className="mt-5 inline-block rounded-md bg-[#0F2D52] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#1B3F6D]"
        >
          Open the GPA calculator
        </Link>
      </div>
    </div>
  );
}
