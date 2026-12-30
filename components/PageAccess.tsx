"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { pageRule } from "@/lib/navigation";
import { useAccess } from "@/lib/session";

/** Keeps a screen closed to roles without its permission, however they got to its address. */
export function PageAccess({ children }: { children: ReactNode }) {
  const access = useAccess();
  const permission = pageRule(usePathname())?.permission;

  if (access && permission && !access.permissions[permission]) {
    return (
      <div className="mx-auto flex w-full max-w-[1280px] flex-col px-4 py-6 sm:px-8 sm:py-8">
        <p className="rounded-lg border border-dashed border-border py-16 text-center text-sm text-placeholder">
          Your role doesn&apos;t have access to this page. Ask an admin if you need it.
        </p>
      </div>
    );
  }
  return children;
}
