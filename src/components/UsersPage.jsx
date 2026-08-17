import { useState, useEffect, useMemo, useCallback } from "react";
import { Users } from "lucide-react";
import { useAuthContext } from "../context/AuthContext.jsx";
import { useToast } from "../lib/toast.jsx";
import { usePermissions } from "../hooks/usePermissions.js";
import { PERMISSIONS } from "../lib/permissions.js";
import { API_PERM } from "../lib/apiPermissionIds.js";
import AccountWizardForm from "./users/AccountWizardForm.jsx";
import AccountDetailsModal from "./users/AccountDetailsModal.jsx";
import UserTable from "./users/UserTable.jsx";
import AppModal from "./ui/AppModal";
import {
  fetchSalesList,
  salesRecordToUser,
  filterSalesUsers,
  createSalesRecord,
  updateSalesRecord,
  deleteSalesRecord,
  generateSalesId,
  findSalesByEmail,
  normalizeEmail,
} from "../services/salesService.js";
import {
  ensureAccountMeta,
  updateAccountMeta,
  removeAccountMeta,
  syncAccountMetaFromSales,
  enrichUserWithAccount,
  getAllAccountMeta,
  groupUsersByAccount,
} from "../services/accountRegistryService.js";
import {
  loadPlatformAccountsWithMembers,
  createPlatformAccount,
  updatePlatformAccount,
  deletePlatformAccount,
  addAccountUser,
  deleteAccountUser,
  validateMemberCanJoinAccount,
  isMemberAccountConflictError,
  MEMBER_IN_OTHER_ACCOUNT_MESSAGE,
} from "../services/platformAccountsService.js";
import { buildBlockedMemberSaleIds } from "../lib/accountMemberRules.js";
import { fetchRoles } from "../services/roleService.js";
import { buildRoleOptions, getDefaultRoleId, resolveApiRoleId } from "../lib/roleUtils.js";
import { validateUserPhone, validateAccountPhone, normalizeAccountPhoneForInput } from "../lib/phoneValidation.js";
import { STATUS_LABELS, USER_STATUSES } from "../lib/roles.js";

const PAGE_SIZE = 10;

const selectCls = "h-10 w-full border border-gray-200 rounded-lg px-4 text-sm focus:border-[#c9a84c] focus:outline-none bg-white text-right appearance-none";

function FilterSelect({ value, onChange, children, className = "" }) {
  return (
    <div className={`relative ${className}`}>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={selectCls}>
        {children}
      </select>
      <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </div>
    </div>
  );
}

function UsersPageContent() {
  const { user: currentUser } = useAuthContext();
  const toast = useToast();
  const { can, canId } = usePermissions();
  const canCreate = can(PERMISSIONS.ACCOUNT_ADD) || canId(API_PERM.ACCOUNT_ADD);
  const canEdit = can(PERMISSIONS.ACCOUNT_EDIT) || canId(API_PERM.ACCOUNT_EDIT);
  const canDelete = can(PERMISSIONS.ACCOUNT_DELETE) || canId(API_PERM.ACCOUNT_DELETE);
  const canViewDetails = can(PERMISSIONS.ACCOUNT_DETAILS) || canId(API_PERM.ACCOUNT_DETAILS);

  const [salesUsers, setSalesUsers] = useState([]);
  const [platformAccounts, setPlatformAccounts] = useState([]);
  const [accountMeta, setAccountMeta] = useState({});
  const [apiRoles, setApiRoles] = useState([]);
  const [rolesLoading, setRolesLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [filterRole, setFilterRole] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [page, setPage] = useState(1);

  const [showCreate, setShowCreate] = useState(true);
  const [createStep, setCreateStep] = useState("account"); // "account" | "user"
  const [accountDraft, setAccountDraft] = useState({ accountName: "", accountNumber: "", apiAccountId: null });
  const [createUserFormKey, setCreateUserFormKey] = useState(0);
  const [editUser, setEditUser] = useState(null);
  const [editSubmitError, setEditSubmitError] = useState("");
  const [addEmployeeTarget, setAddEmployeeTarget] = useState(null);
  const [addEmployeeFormKey, setAddEmployeeFormKey] = useState(0);
  const [addEmployeeError, setAddEmployeeError] = useState("");
  const [viewAccount, setViewAccount] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const loadSalesUsers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchSalesList();
      syncAccountMetaFromSales(list);
      setAccountMeta(getAllAccountMeta());
      setSalesUsers(list);
      const accounts = await loadPlatformAccountsWithMembers(list);
      setPlatformAccounts(accounts);
    } catch (err) {
      toast.error(err.message || "فشل تحميل الأكونتات");
      setSalesUsers([]);
      setPlatformAccounts([]);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    setRolesLoading(true);
    fetchRoles()
      .then(setApiRoles)
      .catch(() => setApiRoles([]))
      .finally(() => setRolesLoading(false));
    loadSalesUsers();
  }, [loadSalesUsers]);

  const roleOptions = useMemo(() => buildRoleOptions(apiRoles, { apiOnly: true }), [apiRoles]);

  const users = useMemo(() => {
    const baseAccounts = platformAccounts.length
      ? platformAccounts
      : (() => {
        const base = filterSalesUsers(
          salesUsers.map((sale) => salesRecordToUser(sale)),
          { search: "", role: filterRole, status: filterStatus },
        );
        const enriched = base.map((u) => enrichUserWithAccount(u, accountMeta[String(u.uid ?? u.id)]));
        return groupUsersByAccount(enriched);
      })();

    const withMemberFilters = baseAccounts.filter((account) => {
      const members = account.members ?? [];
      if (!filterRole && !filterStatus) return true;
      return members.some((m) => {
        const roleOk = !filterRole || String(m.role_id ?? m.role) === String(filterRole);
        const statusOk = !filterStatus || String(m.status) === String(filterStatus);
        return roleOk && statusOk;
      });
    });

    const term = searchQuery.trim().toLowerCase();
    if (!term) return withMemberFilters;

    return withMemberFilters.filter((account) => {
      const inAccount =
        String(account.accountNumber ?? "").includes(term)
        || account.accountName?.toLowerCase().includes(term)
        || account.accountLabel?.toLowerCase().includes(term)
        || account.accountPhoneDisplay?.includes(term);

      const inMembers = (account.members ?? []).some(
        (u) =>
          u.fullName?.toLowerCase().includes(term)
          || u.email?.toLowerCase().includes(term)
          || String(u.phone ?? "").includes(term),
      );

      return inAccount || inMembers;
    });
  }, [platformAccounts, salesUsers, searchQuery, filterRole, filterStatus, accountMeta]);

  const totalPages = Math.max(1, Math.ceil(users.length / PAGE_SIZE));
  const paged = users.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const pageStart = users.length ? (page - 1) * PAGE_SIZE + 1 : 0;
  const pageEnd = Math.min(page * PAGE_SIZE, users.length);

  const blockedMemberSaleIds = useMemo(
    () => buildBlockedMemberSaleIds(platformAccounts),
    [platformAccounts],
  );

  const ensureMemberCanJoinAccount = (saleId, accountId) => {
    try {
      validateMemberCanJoinAccount({
        saleId,
        accounts: platformAccounts,
        excludeAccountId: accountId,
      });
    } catch (err) {
      toast.error(err.message || MEMBER_IN_OTHER_ACCOUNT_MESSAGE);
      throw err;
    }
  };

  const handleCreateUser = async (form, { onError } = {}) => {
    const accountId = form.apiAccountId
      ?? accountDraft.apiAccountId
      ?? addEmployeeTarget?.apiAccountId
      ?? viewAccount?.apiAccountId;

    const reportError = (msg) => {
      if (onError) onError(msg);
      else if (addEmployeeTarget) setAddEmployeeError(msg);
      else toast.error(msg);
    };

    const accountPhoneCheck = validateAccountPhone(form.accountNumber ?? "");
    const accountNumberForMeta = accountPhoneCheck.valid
      ? accountPhoneCheck.normalized
      : String(form.accountNumber ?? viewAccount?.accountNumber ?? "").trim();

    if (!accountId) {
      if (!form.accountName?.trim()) {
        reportError("أدخل اسم الأكونت");
        return false;
      }
      if (!accountPhoneCheck.valid) {
        reportError(accountPhoneCheck.message || "أدخل رقم جوال سعودي صحيح للأكونت");
        return false;
      }
      reportError("أنشئ الأكونت أولاً من الخطوة الأولى");
      return false;
    }

    if (form.linkExisting && form.existingUserId) {
      const saleId = String(form.existingUserId).trim();
      try {
        ensureMemberCanJoinAccount(saleId, accountId);
      } catch (err) {
        reportError(err.message || MEMBER_IN_OTHER_ACCOUNT_MESSAGE);
        return false;
      }
      setSubmitting(true);
      try {
        await addAccountUser({
          account_id: accountId,
          sale_id: saleId,
        });
        updateAccountMeta(saleId, {
          accountName: form.accountName,
          accountNumber: accountNumberForMeta,
        });
        setAccountMeta(getAllAccountMeta());
        toast.success("تم إضافة الموظف للأكونت");
        setCreateUserFormKey((k) => k + 1);
        setAddEmployeeTarget(null);
        setAddEmployeeError("");
        await loadSalesUsers();
        return true;
      } catch (err) {
        const msg = isMemberAccountConflictError(err)
          ? (err.message || MEMBER_IN_OTHER_ACCOUNT_MESSAGE)
          : (err.message || "فشل ربط الموظف");
        reportError(msg);
        return false;
      } finally {
        setSubmitting(false);
      }
    }

    const email = normalizeEmail(form.email);
    const duplicate = findSalesByEmail(salesUsers, email);
    if (duplicate) {
      reportError(`البريد «${email}» مسجّل مسبقاً`);
      return false;
    }

    const loginEmail = normalizeEmail(currentUser?.email);
    if (loginEmail && email === loginEmail) {
      reportError("لا يمكن استخدام بريد تسجيل دخولك");
      return false;
    }

    const roleId = resolveApiRoleId(form.role, roleOptions);
    if (!roleId) {
      reportError("اختر دوراً صالحاً من القائمة");
      return false;
    }

    const phoneCheck = validateUserPhone(form.phone);
    if (!phoneCheck.valid) {
      reportError(phoneCheck.message);
      return false;
    }

    if (!form.password || form.password.length < 8) {
      reportError("كلمة المرور يجب أن تكون 8 أحرف على الأقل");
      return false;
    }

    setSubmitting(true);
    setAddEmployeeError("");
    try {
      const id = generateSalesId();
      await createSalesRecord({
        id,
        name: form.fullName,
        phone: phoneCheck.normalized,
        email: form.email,
        password: form.password,
        role_id: roleId,
      });
      await addAccountUser({ account_id: accountId, sale_id: id });
      ensureAccountMeta(id, {
        accountName: form.accountName,
        accountNumber: accountNumberForMeta,
      });
      setAccountMeta(getAllAccountMeta());
      toast.success("تم إضافة الموظف داخل الأكونت");
      setCreateUserFormKey((k) => k + 1);
      setAddEmployeeTarget(null);
      setAddEmployeeError("");
      await loadSalesUsers();
      return true;
    } catch (err) {
      const msg = isMemberAccountConflictError(err)
        ? (err.message || MEMBER_IN_OTHER_ACCOUNT_MESSAGE)
        : (err.message || "فشل إضافة الموظف");
      reportError(msg);
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = async (form) => {
    if (!editUser) return;

    const phoneCheck = validateUserPhone(form.phone);
    if (!phoneCheck.valid) {
      setEditSubmitError(phoneCheck.message);
      return;
    }

    const roleId = resolveApiRoleId(form.role, roleOptions);
    if (!roleId) {
      setEditSubmitError("اختر دوراً صالحاً من القائمة");
      return;
    }

    setSubmitting(true);
    setEditSubmitError("");
    try {
      const staffId = editUser.uid ?? editUser.id;
      const accountId = editUser.apiAccountId;

      if (accountId) {
        await updatePlatformAccount(accountId, {
          name: form.accountName,
          account_number: form.accountNumber,
        });
      }

      await updateSalesRecord(staffId, {
        name: form.fullName,
        phone: phoneCheck.normalized,
        email: editUser.email,
        role_id: roleId,
      });
      updateAccountMeta(staffId, {
        accountName: form.accountName,
        accountNumber: form.accountNumber,
      });
      setAccountMeta(getAllAccountMeta());
      toast.success("تم تحديث الأكونت");
      setEditUser(null);
      setEditSubmitError("");
      await loadSalesUsers();
    } catch (err) {
      setEditSubmitError(err.message || "فشل تحديث الأكونت");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const members = deleteTarget.members?.length
      ? deleteTarget.members
      : [deleteTarget];

    setDeletingId(deleteTarget.accountKey ?? deleteTarget.uid ?? deleteTarget.id);
    setDeleteTarget(null);
    try {
      if (deleteTarget.apiAccountId) {
        for (const member of members) {
          if (member.linkId) {
            await deleteAccountUser(member.linkId);
          }
        }
        await deletePlatformAccount(deleteTarget.apiAccountId);
        toast.success("تم حذف الأكونت بنجاح");
        await loadSalesUsers();
        return;
      }

      for (const member of members) {
        const id = member.uid ?? member.id;
        await deleteSalesRecord(id);
        removeAccountMeta(id);
      }
      setAccountMeta(getAllAccountMeta());
      toast.success("تم حذف الأكونت بنجاح");
      const deletedIds = new Set(members.map((m) => String(m.uid ?? m.id)));
      setSalesUsers((prev) => prev.filter((s) => !deletedIds.has(String(s.id))));
    } catch (err) {
      toast.error(err.message || "فشل حذف الأكونت");
    } finally {
      setDeletingId(null);
    }
  };

  const handleEditAccount = (account) => {
    const firstMember = account.members?.[0] ?? account;
    setEditSubmitError("");
    setEditUser({
      ...firstMember,
      apiAccountId: account.apiAccountId,
      accountName: account.accountName ?? firstMember.accountName,
      accountNumber: account.accountNumber ?? firstMember.accountNumber,
      members: account.members ?? [firstMember],
    });
  };

  const openAddEmployeeToAccount = (account) => {
    if (!account) return;
    setEditUser(null);
    setEditSubmitError("");
    setAddEmployeeError("");
    setAddEmployeeTarget({
      accountName: account.accountName ?? "",
      accountNumber: normalizeAccountPhoneForInput(account.accountNumber ?? ""),
      apiAccountId: account.apiAccountId ?? null,
    });
    setAddEmployeeFormKey((k) => k + 1);
  };

  const handleRemoveMemberFromAccount = async (member) => {
    if (!member) return;
    if (member.linkId) {
      try {
        await deleteAccountUser(member.linkId);
        toast.success("تم إزالة الموظف من الأكونت");
        await loadSalesUsers();
      } catch (err) {
        toast.error(err.message || "فشل إزالة الموظف");
      }
      return;
    }
    const id = member.uid ?? member.id;
    if (!id) return;
    try {
      await deleteSalesRecord(id);
      removeAccountMeta(id);
      setAccountMeta(getAllAccountMeta());
      toast.success("تم حذف الموظف");
      await loadSalesUsers();
    } catch (err) {
      toast.error(err.message || "فشل حذف الموظف");
    }
  };

  // حدّث تفاصيل الأكونت المفتوحة بعد أي تحميل جديد
  useEffect(() => {
    if (!viewAccount) return;
    const key = viewAccount.accountKey;
    const fresh = users.find((a) => a.accountKey === key);
    if (fresh) setViewAccount(fresh);
  }, [users, viewAccount?.accountKey]);

  const paginationNumbers = useMemo(() => {
    const max = Math.min(totalPages, 5);
    return Array.from({ length: max }, (_, i) => i + 1);
  }, [totalPages]);

  const createFormContent = createStep === "account" ? (
    <AccountWizardForm
      mode="account"
      existingSales={salesUsers}
      accountMeta={accountMeta}
      blockedMemberSaleIds={blockedMemberSaleIds}
      roles={roleOptions}
      rolesReady={!rolesLoading && roleOptions.length > 0}
      defaultRoleId={getDefaultRoleId(apiRoles)}
      loading={submitting}
      initial={{ accountName: "", accountNumber: "" }}
      onSubmit={async (draft) => {
        const phoneCheck = validateAccountPhone(draft.accountNumber);
        if (!draft.accountName?.trim()) {
          toast.error("أدخل اسم الأكونت");
          return;
        }
        if (!phoneCheck.valid) {
          toast.error(phoneCheck.message || "أدخل رقم جوال سعودي صحيح للأكونت");
          return;
        }
        setSubmitting(true);
        try {
          const created = await createPlatformAccount({
            name: draft.accountName.trim(),
            account_number: phoneCheck.normalized,
          });
          setAccountDraft({
            accountName: created.name ?? draft.accountName,
            accountNumber: created.account_number ?? phoneCheck.normalized,
            apiAccountId: created.id,
          });
          setCreateStep("user");
          setCreateUserFormKey((k) => k + 1);
          toast.success("تم إنشاء الأكونت — أضيفي الموظف الآن");
        } catch (err) {
          toast.error(err.message || "فشل إنشاء الأكونت");
        } finally {
          setSubmitting(false);
        }
      }}
      onCancel={() => {
        setShowCreate(false);
        setCreateStep("account");
        setAccountDraft({ accountName: "", accountNumber: "", apiAccountId: null });
      }}
    />
  ) : (
    <AccountWizardForm
      key={`user-${createUserFormKey}-${roleOptions.map((r) => r.id).join("-")}`}
      mode="user"
      accountDraft={accountDraft}
      existingSales={salesUsers}
      accountMeta={accountMeta}
      blockedMemberSaleIds={blockedMemberSaleIds}
      roles={roleOptions}
      rolesReady={!rolesLoading && roleOptions.length > 0}
      defaultRoleId={getDefaultRoleId(apiRoles)}
      loading={submitting}
      showAddAnother
      onAddAnother={() => setCreateUserFormKey((k) => k + 1)}
      onSubmit={handleCreateUser}
      onCancel={() => {
        setShowCreate(false);
        setCreateStep("account");
        setAccountDraft({ accountName: "", accountNumber: "", apiAccountId: null });
      }}
    />
  );

  return (
    <div className="w-full space-y-5 pb-8" dir="rtl">
      {/* عنوان الصفحة */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Users className="w-6 h-6 text-[#9C6402]" />
          <h1 className="text-xl font-bold text-gray-800">إدارة الأكونتات</h1>
        </div>
        <div className="relative w-full sm:max-w-xs">
          <input
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder="بحث بالاسم أو رقم الأكونت..."
            className="w-full h-10 border border-gray-200 rounded-lg pr-10 pl-4 text-sm text-right focus:border-[#c9a84c] focus:outline-none bg-white"
          />
          <div className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
        </div>
      </div>

      {/* نموذج إضافة أكونت */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="text-sm font-bold text-gray-800">إضافة أكونت جديد</h2>
          <button
            type="button"
            onClick={() => {
              setShowCreate((v) => !v);
              setCreateStep("account");
              setAccountDraft({ accountName: "", accountNumber: "", apiAccountId: null });
              setCreateUserFormKey((k) => k + 1);
            }}
            className="text-xs text-gray-500 hover:text-gray-700 border border-gray-200 px-3 py-1.5 rounded-lg"
          >
            {showCreate ? "إخفاء النموذج" : "إظهار النموذج"}
          </button>
        </div>
        {showCreate && (
          <div className="p-5">
            {canCreate ? (
              createFormContent
            ) : (
              <p className="text-sm text-gray-400 text-center py-6">ليس لديك صلاحية إضافة أكونت</p>
            )}
          </div>
        )}
      </div>

      {/* سجل الأكونتات */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h3 className="text-sm font-bold text-gray-800">
            سجل الأكونتات
            <span className="mr-2 text-gray-400 font-normal">({users.length})</span>
          </h3>
          <div className="flex flex-col sm:flex-row gap-2 sm:max-w-md w-full sm:w-auto">
            <input
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="بحث سريع..."
              className="h-10 border border-gray-200 rounded-lg px-4 text-sm text-right focus:border-[#c9a84c] focus:outline-none bg-white flex-1"
            />
            <FilterSelect
              value={filterStatus}
              onChange={(v) => { setFilterStatus(v); setPage(1); }}
              className="sm:w-36"
            >
              <option value="">جميع الحالات</option>
              {Object.values(USER_STATUSES).map((key) => (
                <option key={key} value={key}>{STATUS_LABELS[key]}</option>
              ))}
            </FilterSelect>
          </div>
        </div>

        <UserTable
          users={paged}
          loading={loading}
          accountsMode
          roles={roleOptions}
          onView={canViewDetails ? setViewAccount : undefined}
          onEdit={canEdit ? handleEditAccount : undefined}
          onDelete={canDelete ? setDeleteTarget : undefined}
          canEdit={canEdit}
          canDelete={canDelete}
          deletingId={deletingId}
        />

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-t border-gray-100 bg-gray-50/40">
          <p className="text-xs text-gray-500">
            إظهار {pageStart}–{pageEnd} من أصل {users.length} أكونت
          </p>
          {totalPages > 1 && (
            <div className="flex items-center gap-1">
              {paginationNumbers.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPage(n)}
                  className={`min-w-[2rem] h-8 px-2 rounded text-xs font-bold transition-colors ${
                    page === n
                      ? "bg-[#9C6402] text-white"
                      : "bg-white border border-gray-200 text-gray-600 hover:bg-gray-50"
                  }`}
                >
                  {n}
                </button>
              ))}
              {totalPages > 5 && (
                <span className="text-xs text-gray-400 px-1">…</span>
              )}
            </div>
          )}
        </div>
      </div>

      <AccountDetailsModal
        isOpen={!!viewAccount}
        onClose={() => setViewAccount(null)}
        account={viewAccount}
        members={viewAccount?.members ?? []}
        roles={roleOptions}
        existingSales={salesUsers}
        accountMeta={accountMeta}
        canAddEmployee={canEdit}
        canDeleteEmployee={canEdit}
        rolesReady={!rolesLoading && roleOptions.length > 0}
        defaultRoleId={getDefaultRoleId(apiRoles)}
        submitting={submitting}
        onAddEmployeeSubmit={async (form, { onError } = {}) => {
          const draft = {
            ...form,
            apiAccountId: viewAccount?.apiAccountId,
            accountName: viewAccount?.accountName ?? form.accountName,
            accountNumber: viewAccount?.accountNumber ?? form.accountNumber,
          };
          return handleCreateUser(draft, { onError });
        }}
        onRemoveMember={handleRemoveMemberFromAccount}
        blockedMemberSaleIds={blockedMemberSaleIds}
      />

      <AppModal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="حذف الأكونت"
        size="sm"
      >
        <div className="space-y-4 text-right" dir="rtl">
          <p className="text-sm text-gray-600">
            هل أنت متأكد من حذف هذا الأكونت
            {(deleteTarget?.memberCount ?? deleteTarget?.members?.length ?? 1) > 1
              ? ` وجميع الموظفين داخله (${deleteTarget.memberCount ?? deleteTarget.members.length})؟`
              : "؟"}
            {" "}لا يمكن التراجع عن هذا الإجراء.
          </p>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="w-full sm:w-auto px-5 py-2.5 border border-gray-200 text-gray-600 text-sm rounded-xl hover:bg-gray-50"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={handleDelete}
              className="w-full sm:w-auto px-5 py-2.5 bg-red-600 text-white text-sm font-bold rounded-xl hover:bg-red-700 transition-colors"
            >
              حذف
            </button>
          </div>
        </div>
      </AppModal>

      <AppModal
        isOpen={!!editUser}
        onClose={() => {
          setEditUser(null);
          setEditSubmitError("");
        }}
        title="تعديل الأكونت"
        isSubmitting={submitting}
        size="lg"
      >
        {editUser && (
          <AccountWizardForm
            mode="edit"
            accountDraft={{
              accountName: editUser.accountName,
              accountNumber: editUser.accountNumber,
              apiAccountId: editUser.apiAccountId,
            }}
            initial={editUser}
            roles={roleOptions}
            rolesReady={!rolesLoading && roleOptions.length > 0}
            defaultRoleId={getDefaultRoleId(apiRoles)}
            existingSales={salesUsers}
            accountMeta={accountMeta}
            loading={submitting}
            submitError={editSubmitError}
            onSubmit={handleEdit}
            onCancel={() => {
              setEditUser(null);
              setEditSubmitError("");
            }}
            onAddEmployee={
              canEdit
                ? () => openAddEmployeeToAccount(editUser)
                : undefined
            }
          />
        )}
      </AppModal>

      <AppModal
        isOpen={!!addEmployeeTarget}
        onClose={() => {
          setAddEmployeeTarget(null);
          setAddEmployeeError("");
        }}
        title="إضافة موظف"
        subtitle={addEmployeeTarget?.accountName ?? ""}
        isSubmitting={submitting}
        size="lg"
        zIndex={10050}
      >
        {addEmployeeTarget && (
          <AccountWizardForm
            key={`add-employee-${addEmployeeFormKey}-${roleOptions.map((r) => r.id).join("-")}`}
            mode="user"
            accountDraft={addEmployeeTarget}
            existingSales={salesUsers}
            accountMeta={accountMeta}
            blockedMemberSaleIds={blockedMemberSaleIds}
            roles={roleOptions}
            rolesReady={!rolesLoading && roleOptions.length > 0}
            defaultRoleId={getDefaultRoleId(apiRoles)}
            loading={submitting}
            submitError={addEmployeeError}
            onSubmit={async (form) => {
              const ok = await handleCreateUser({
                ...form,
                apiAccountId: addEmployeeTarget.apiAccountId,
                accountName: addEmployeeTarget.accountName,
                accountNumber: addEmployeeTarget.accountNumber,
              });
              if (!ok) return;
            }}
            onCancel={() => {
              setAddEmployeeTarget(null);
              setAddEmployeeError("");
            }}
          />
        )}
      </AppModal>
    </div>
  );
}

export default function UsersPage() {
  return <UsersPageContent />;
}
