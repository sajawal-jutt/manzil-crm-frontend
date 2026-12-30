import type { PermissionModule, Scope } from "@/lib/api";

export type Grants = Map<string, Scope | null>;

const REACH: Scope[] = ["own", "team", "all"];
const reachOf = (scope: Scope | null | undefined) => (scope ? REACH.indexOf(scope) : -1);

/** The permission that opens a module's records, or undefined when any staff member can see them. */
export function viewPermission(module: PermissionModule) {
  return module.permissions.find((permission) => permission.key.endsWith(".view"));
}

/** Grants a permission or changes its reach. Nobody can act on records they can't see, so View always covers the rest. */
export function grant(grants: Grants, module: PermissionModule, key: string, scope: Scope | null): Grants {
  const next = new Map(grants).set(key, scope);
  const view = viewPermission(module);
  if (!view) return next;

  if (key === view.key) {
    for (const { key: other } of module.permissions) {
      if (reachOf(next.get(other)) > reachOf(scope)) next.set(other, scope);
    }
  } else if (!next.has(view.key) || reachOf(scope) > reachOf(next.get(view.key))) {
    next.set(view.key, view.scoped ? (scope ?? "own") : null);
  }
  return next;
}

/** Takes a permission away. Without View, the rest of its module goes too. */
export function revoke(grants: Grants, module: PermissionModule, key: string): Grants {
  const next = new Map(grants);
  next.delete(key);
  if (key === viewPermission(module)?.key) for (const permission of module.permissions) next.delete(permission.key);
  return next;
}
