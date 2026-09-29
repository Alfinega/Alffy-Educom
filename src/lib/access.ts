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
// no delete, no set-password) — HOD/staff roles get no plugin perms in
// Phase 1; impersonation stays admins-only (see security-impersonation.md).
const instAdmin = ac.newRole({
  user: ["create", "list", "set-role", "ban", "impersonate"],
  session: ["list", "revoke"],
});

export const accessControl = ac;
export const pluginRoles = {
  system_master: allUser,
  system_admin: allUser,
  institution_admin: instAdmin,
};
