import { createAccessControl } from "better-auth/plugins/access";

// Plugin-level enforcement (coarse). Fine-grained scope (same institution,
// downward chain) lives in permissions.ts and the admin API wrapper.
const ac = createAccessControl({
  user: [
    "create",
    "list",
    "set-role",
    "ban",
    "impersonate",
    "impersonate-admins",
    "delete",
    "set-password",
  ],
  session: ["list", "revoke"],
});

const allUser = ac.newRole({
  user: [
    "create",
    "list",
    "set-role",
    "ban",
    "impersonate",
    "impersonate-admins",
    "delete",
    "set-password",
  ],
  session: ["list", "revoke"],
});

// Institution admins: manage non-admin users only (no impersonate-admins,
// no delete, no set-password) — operator/HOD/teacher and below get no plugin
// perms in Phase 1; impersonation stays admins-only (see security-impersonation.md).
const instAdmin = ac.newRole({
  user: ["create", "list", "set-role", "ban", "impersonate"],
  session: ["list", "revoke"],
});

// Non-admin roles exist in the plugin registry (so they can be assigned)
// but carry zero permissions — all privileged actions flow through our
// guarded wrappers + the three admin roles above.
const noAccess = ac.newRole({ user: [], session: [] });

export const accessControl = ac;
export const pluginRoles = {
  system_master: allUser,
  system_admin: allUser,
  institution_admin: instAdmin,
  system_operator: noAccess,
  hod: noAccess,
  teacher: noAccess,
  student: noAccess,
  parent: noAccess,
};
