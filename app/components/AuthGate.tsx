"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { BACKEND_ENABLED } from "../lib/backend";
import { useSession } from "../lib/useSession";
import { OfflineNotice } from "./Offline";

/**
 * Pages anyone may open without signing in.
 *
 * The calculator converts grades in the browser and stores nothing, so it
 * needs no account; its transcript list and saved-scale library are the parts
 * that do, and those are blurred when signed out or offline.
 */
const PUBLIC_PATHS = ["/login", "/calculator"];

const isPublicPath = (pathname: string) =>
  PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

const isLoginPath = (pathname: string) => pathname === "/login" || pathname.startsWith("/login/");

/**
 * Keeps every page except the public ones behind sign-in, sending signed-out
 * visitors to the login page and back again afterwards.
 *
 * This only hides screens. The security boundary is API Gateway's JWT
 * authorizer, which refuses API calls without a valid token (docs/login.md).
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useSession();
  const isPublic = isPublicPath(pathname);
  const signedOut = session === null && !isPublic;

  useEffect(() => {
    // With the backend down nobody can sign in, so there is nowhere to send
    // them: they get the notice below instead of a redirect loop.
    if (!signedOut || !BACKEND_ENABLED) return;
    const here = pathname + window.location.search;
    router.replace(`/login/?next=${encodeURIComponent(here)}`);
  }, [signedOut, pathname, router]);

  if (isPublic || session) return children;

  if (!BACKEND_ENABLED && !isLoginPath(pathname)) {
    return <OfflineNotice what="This page" />;
  }

  // Signed out, or storage not read yet (prerender and first hydration pass).
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0C2340]">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-[#FFB81C]" />
    </div>
  );
}
