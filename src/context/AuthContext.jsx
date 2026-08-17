import { createContext, useContext, useEffect, useState, useCallback, useMemo } from "react";
import {
  loginWithEmail,
  logout as authLogout,
  getSession,
  fetchUserProfile,
  saleToProfile,
  validateStoredAccountSession,
  prepareAccountLogin,
} from "../services/authService.js";
import { resolveCurrentAccountDisplay } from "../services/accountScopeService.js";
import { subscribeLocalAccountSessionChanges } from "../lib/accountLocalSessionLock.js";
import { loadRolePermissionKeys } from "../services/permissionService.js";
import { fetchRoles, isProtectedRole } from "../services/roleService.js";
import { ROLES, ROLE_LABELS } from "../lib/roles.js";
import { resolvePermissions, createRoleAccess } from "../lib/roleAccess.js";

const AuthContext = createContext(null);

function mapUser(profile, access, roleLabel) {
  if (!profile) return null;
  const fullName = profile.fullName ?? profile.name ?? "";
  const parts = fullName.split(" ");
  return {
    uid: profile.uid ?? profile.id,
    id: profile.uid ?? profile.id,
    email: profile.email ?? "",
    displayName: fullName,
    fullName,
    firstName: parts[0] ?? "",
    lastName: parts.slice(1).join(" "),
    phone: profile.phone ?? "",
    department: profile.department ?? "",
    photoURL: profile.avatar ?? null,
    imageUrl: profile.avatar ?? null,
    role: profile.role_id != null ? String(profile.role_id) : (profile.role ?? ROLES.SUPPORT),
    role_id: profile.role_id ?? null,
    status: profile.status ?? "active",
    permissions: access.permissions,
    roleLabel,
  };
}

async function loadRolePermissions(roleId, roleName) {
  if (isProtectedRole({ id: roleId, name: roleName })) return ["*"];
  if (roleId == null || roleId === "") return [];

  try {
    return await loadRolePermissionKeys(roleId);
  } catch (err) {
    console.warn("[auth] load role permissions:", err);
    return [];
  }
}

async function resolveRoleLabel(roleId) {
  if (roleId == null || roleId === "") return "";
  try {
    const roles = await fetchRoles();
    const match = roles.find((r) => String(r.id) === String(roleId));
    return match?.name ?? "";
  } catch {
    return "";
  }
}

export function AuthProvider({ children }) {
  const [profile, setProfile] = useState(null);
  const [rolePermissions, setRolePermissions] = useState(undefined);
  const [roleLabel, setRoleLabel] = useState("");
  const [accountLabel, setAccountLabel] = useState("");
  const [loading, setLoading] = useState(true);
  const [permissionsLoading, setPermissionsLoading] = useState(false);

  const loadAccountLabel = useCallback(async () => {
    try {
      const { accountName } = await resolveCurrentAccountDisplay();
      setAccountLabel(accountName || "");
    } catch {
      setAccountLabel("");
    }
  }, []);

  const applyProfile = useCallback(async (p) => {
    setProfile(p);
    if (!p) {
      setRolePermissions(undefined);
      setRoleLabel("");
      setAccountLabel("");
      setPermissionsLoading(false);
      return;
    }

    setPermissionsLoading(true);
    try {
      const label = await resolveRoleLabel(p.role_id);
      setRoleLabel(label || ROLE_LABELS[p.role] || String(p.role_id ?? ""));
      const perms = await loadRolePermissions(p.role_id, label);
      setRolePermissions(perms);
      await loadAccountLabel();
    } finally {
      setPermissionsLoading(false);
    }
  }, [loadAccountLabel]);

  const bootstrap = useCallback(async () => {
    setLoading(true);
    try {
      const { valid, session, error } = await validateStoredAccountSession();
      if (!valid || !session?.sale) {
        await applyProfile(null);
        if (error?.message) console.warn("[auth] account session:", error.message);
        return;
      }
      await applyProfile(saleToProfile(session.sale));
    } finally {
      setLoading(false);
    }
  }, [applyProfile]);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (!profile?.id) return undefined;
    const session = getSession();
    const accountIds = (session?.accountSession?.accountIds ?? []).map(String);
    const laravelLock = session?.accountSession?.backend === "laravel";

    const kick = async (reason) => {
      // لا نطلّع إلا عند تعارض جلسة حقيقي (مستخدم آخر)
      if (reason && reason !== "superseded") return;
      await authLogout();
      setProfile(null);
      setRolePermissions(undefined);
      setRoleLabel("");
      setAccountLabel("");
    };

    const unsubStorage =
      !laravelLock && accountIds.length
        ? subscribeLocalAccountSessionChanges(accountIds, session.sale, () => kick("superseded"))
        : () => {};

    const check = async ({ network = false } = {}) => {
      const { valid, error } = await validateStoredAccountSession({ network });
      if (!valid && (error?.code === "ACCOUNT_SESSION_SUPERSEDED" || error?.code === "ACCOUNT_SESSION_ACTIVE")) {
        await kick("superseded");
        if (error?.message) console.warn("[auth] account session ended:", error.message);
      }
    };

    if (!laravelLock && !accountIds.length) return undefined;

    const onFocus = () => {
      // على التركيز: فحص محلي فقط (بدون طلب شبكة)
      check({ network: false });
    };
    window.addEventListener("focus", onFocus);
    // كل 5 دقايق فحص محلي؛ كل 15 دقيقة تحديث خفيف من الشبكة
    const localInterval = setInterval(() => check({ network: false }), 300_000);
    const networkInterval = setInterval(() => check({ network: true }), 900_000);
    return () => {
      unsubStorage();
      window.removeEventListener("focus", onFocus);
      clearInterval(localInterval);
      clearInterval(networkInterval);
    };
  }, [profile?.id]);

  const login = useCallback(
    async (email, password, accountId = null, accountNameHint = "") => {
      const { sale } = await loginWithEmail(email, password, accountId, accountNameHint);
      await applyProfile(saleToProfile(sale));
    },
    [applyProfile],
  );

  const loginWithAccountChoice = useCallback(
    async (email, password) => {
      const prep = await prepareAccountLogin(email, password);
      if (prep.mode === "done") {
        await applyProfile(saleToProfile(prep.sale));
        return { needsAccountPick: false };
      }
      return { needsAccountPick: true, accounts: prep.accounts ?? [] };
    },
    [applyProfile],
  );

  const completeLogin = useCallback(
    async (sale) => {
      await applyProfile(saleToProfile(sale));
    },
    [applyProfile]
  );

  const logout = useCallback(async () => {
    await authLogout();
    setProfile(null);
    setRolePermissions(undefined);
    setRoleLabel("");
    setAccountLabel("");
  }, []);

  const effectiveRole =
    profile?.role_id != null ? String(profile.role_id) : (profile?.role ?? ROLES.SUPPORT);

  const refreshUser = useCallback(async () => {
    const session = getSession();
    if (!session?.sale?.id) return null;
    const p = await fetchUserProfile(session.sale.id);
    if (p) await applyProfile(p);
    return p;
  }, [applyProfile]);

  /** إعادة تحميل صلاحيات الدور الحالي من الـ API (بعد تعديل الصلاحيات) */
  const refreshPermissions = useCallback(async () => {
    if (!profile?.role_id) return;
    const label = roleLabel || (await resolveRoleLabel(profile.role_id));
    const perms = await loadRolePermissions(profile.role_id, label);
    setRolePermissions(perms);
  }, [profile?.role_id, roleLabel]);

  const permissions = useMemo(
    () => resolvePermissions(effectiveRole, rolePermissions, profile?.permissions),
    [effectiveRole, rolePermissions, profile?.permissions]
  );

  const access = useMemo(
    () => createRoleAccess({ roleId: effectiveRole, permissions }),
    [effectiveRole, permissions]
  );

  const user = useMemo(() => mapUser(profile, access, roleLabel), [profile, access, roleLabel]);

  const isLoaded = !loading;
  const isSignedIn = isLoaded && profile !== null;

  const value = {
    user,
    profile,
    role: effectiveRole,
    roleLabel,
    accountLabel,
    permissions: access.permissions,
    access,
    loading: !isLoaded,
    permissionsLoading,
    isLoaded,
    isSignedIn,
    login,
    loginWithAccountChoice,
    completeLogin,
    logout,
    signOut: logout,
    refreshUser,
    refreshPermissions,
    firebaseUser: null,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuthContext() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuthContext must be used inside <AuthProvider>");
  return ctx;
}
