import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { Plus, Trash2, Pencil } from "lucide-react";
import AppModal from "../ui/AppModal";
import AccountWizardForm from "./AccountWizardForm.jsx";
import { getRoleLabel } from "../../lib/roleUtils.js";
import { formatAccountPhone, enrichUserWithAccount } from "../../services/accountRegistryService.js";
import { salesRecordToUser } from "../../services/salesService.js";
import { normalizeAccountPhoneForInput } from "../../lib/phoneValidation.js";
import { useToast } from "../../lib/toast.jsx";
import PasswordDisplay from "../ui/PasswordDisplay.jsx";
import { extractSalePassword } from "../../services/salesService.js";
import {
  createAccountReplacement,
  updateAccountReplacement,
  deleteAccountReplacement,
  fetchAccountReplacement,
  fetchReplacementsForAccountMembers,
  mapReplacementToUiRow,
  resolveReplacementDisplay,
  isReplacementExpired,
} from "../../services/accountReplacementsService.js";

/** datetime input يفتح الكالندر بالضغط على أي حتة فيه */
function DateTimeClickInput({ label, value, onChange, min }) {
  const inputRef = useRef(null);

  const openPicker = () => {
    try {
      inputRef.current?.showPicker?.();
    } catch {
      /* ignore */
    }
    inputRef.current?.focus();
  };

  return (
    <div>
      <p className="text-[11px] text-gray-400 mb-1 text-right">{label}</p>
      <div
        className="relative w-full cursor-pointer"
        onClick={openPicker}
      >
        <input
          ref={inputRef}
          type="datetime-local"
          value={value}
          min={min}
          onChange={(e) => onChange(e.target.value)}
          className="w-full h-10 border border-gray-200 rounded-xl px-3 text-sm focus:border-[#c9a84c] focus:outline-none bg-white cursor-pointer"
          style={{ colorScheme: "light" }}
        />
      </div>
    </div>
  );
}

function UserSearchInput({ users = [], value, selected, onChange, onSelect, disabled }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);

  const filtered = useMemo(() => {
    const term = String(value ?? "").trim().toLowerCase();
    if (!term) return users.slice(0, 30);
    const digits = term.replace(/\D/g, "");
    return users
      .filter((u) => {
        const name = String(u.fullName ?? u.name ?? "").toLowerCase();
        const email = String(u.email ?? "").toLowerCase();
        const phone = String(u.phone ?? "").replace(/\D/g, "");
        return name.includes(term) || email.includes(term) || (digits && phone.includes(digits));
      })
      .slice(0, 30);
  }, [users, value]);

  useEffect(() => {
    const onDoc = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  return (
    <div ref={ref} className="relative flex-1 min-w-0">
      <input
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          if (selected) onSelect(null);
        }}
        onFocus={() => !disabled && setOpen(true)}
        placeholder="اختر البديل..."
        className="w-full h-10 border border-gray-200 rounded-xl px-3 text-sm text-right focus:border-[#c9a84c] focus:outline-none bg-white"
        disabled={disabled}
        autoComplete="off"
      />
      {open && !disabled && (
        <ul className="absolute z-40 mt-1 w-full max-h-44 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-lg py-1">
          {filtered.length === 0 ? (
            <li className="px-3 py-2 text-xs text-gray-400 text-right">لا توجد نتائج</li>
          ) : (
            filtered.map((u) => (
              <li key={u.uid ?? u.id}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onSelect(u);
                    onChange(u.fullName || u.name || "");
                    setOpen(false);
                  }}
                  className="w-full px-3 py-2 text-sm text-right hover:bg-amber-50 text-gray-700"
                >
                  <span className="block font-medium">{u.fullName || u.name || "—"}</span>
                  <span className="block text-[11px] text-gray-400" dir="ltr">
                    {u.phone || "—"}
                    {u.email ? ` · ${u.email}` : ""}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

export default function AccountDetailsModal({
  isOpen,
  onClose,
  account,
  members = [],
  roles = [],
  existingSales = [],
  accountMeta = {},
  canAddEmployee = false,
  canDeleteEmployee = false,
  rolesReady = true,
  defaultRoleId,
  submitting = false,
  onAddEmployeeSubmit,
  onRemoveMember,
  blockedMemberSaleIds = null,
}) {
  const toast = useToast();
  const [showAssign, setShowAssign] = useState(false);
  const [assignAccountUserId, setAssignAccountUserId] = useState("");
  const [assignSubstitute, setAssignSubstitute] = useState("");
  const [substituteQuery, setSubstituteQuery] = useState("");
  const [assignFromDate, setAssignFromDate] = useState("");
  const [assignToDate, setAssignToDate] = useState("");
  const [assignments, setAssignments] = useState([]);
  const [assignmentsLoading, setAssignmentsLoading] = useState(false);
  const [assignSaving, setAssignSaving] = useState(false);
  const [editingReplacementId, setEditingReplacementId] = useState(null);
  const [showAddPopup, setShowAddPopup] = useState(false);
  const [addEmployeeError, setAddEmployeeError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(null);

  const accountName = account?.accountName || "—";
  const accountPhone = account?.accountPhoneDisplay || formatAccountPhone(account?.accountNumber);

  const displayMembers = useMemo(() => {
    return Array.isArray(members) ? members : [];
  }, [members]);

  const membersWithLink = useMemo(
    () => displayMembers.filter((m) => m.linkId ?? m.accountUserId),
    [displayMembers],
  );

  const useReplacementsApi = Boolean(account?.apiAccountId) || membersWithLink.length > 0;

  const getMemberPassword = useCallback((member) => {
    const saleId = String(member?.uid ?? member?.id ?? "").trim();
    const sale = existingSales.find((s) => String(s.id) === saleId);
    return extractSalePassword(sale ?? member);
  }, [existingSales]);

  const reloadAssignments = useCallback(async () => {
    if (!useReplacementsApi || !membersWithLink.length) {
      setAssignments([]);
      return;
    }
    setAssignmentsLoading(true);
    try {
      const rows = await fetchReplacementsForAccountMembers(membersWithLink);
      const mapped = await Promise.all(
        rows.map((row) => resolveReplacementDisplay(row, displayMembers, existingSales)),
      );
      setAssignments(mapped.filter((row) => !isReplacementExpired(row)));
    } catch (err) {
      toast.error(err.message || "فشل تحميل البدائل");
      setAssignments([]);
    } finally {
      setAssignmentsLoading(false);
    }
  }, [useReplacementsApi, membersWithLink, displayMembers, existingSales, toast]);

  const searchableUsers = useMemo(() => {
    return existingSales.map((sale) => {
      const user = salesRecordToUser(sale);
      return enrichUserWithAccount(user, accountMeta[String(user.uid ?? user.id)]);
    });
  }, [existingSales, accountMeta]);

  useEffect(() => {
    if (!isOpen) {
      setAssignments([]);
      setShowAssign(false);
      setAssignAccountUserId("");
      setAssignSubstitute("");
      setSubstituteQuery("");
      setAssignFromDate("");
      setAssignToDate("");
      setEditingReplacementId(null);
      setShowAddPopup(false);
      setConfirmDelete(null);
      return;
    }
    reloadAssignments();
  }, [isOpen, reloadAssignments]);

  // حذف تلقائي للبدائل عند انتهاء وقتها بالثانية
  useEffect(() => {
    if (!isOpen || assignments.length === 0) return;

    const now = Date.now();
    // أقرب وقت انتهاء في المستقبل
    const futureTimes = assignments
      .map((a) => {
        const raw = a.endDateApi ?? a.toDate;
        if (!raw) return 0;
        const s = String(raw).trim();
        const t = new Date(s.includes("T") ? s : s.replace(" ", "T")).getTime();
        return t > now ? t : 0;
      })
      .filter(Boolean);

    if (futureTimes.length === 0) return;

    const nearest = Math.min(...futureTimes);
    const delay = nearest - now;
    if (delay <= 0) return;

    const timer = setTimeout(async () => {
      // احذف كل البدائل التي انتهى وقتها
      const expired = assignments.filter((a) => isReplacementExpired(a));
      for (const a of expired) {
        try {
          await deleteAccountReplacement(a.id);
        } catch {
          /* ignore */
        }
      }
      if (expired.length > 0) {
        reloadAssignments();
      }
    }, delay + 1000); // +1 ثانية buffer

    return () => clearTimeout(timer);
  }, [isOpen, assignments, reloadAssignments]);

  const selectedSubstituteUser = useMemo(
    () => searchableUsers.find((u) => String(u.uid ?? u.id) === String(assignSubstitute)) ?? null,
    [searchableUsers, assignSubstitute],
  );

  const resetAssignForm = () => {
    setAssignAccountUserId("");
    setAssignSubstitute("");
    setSubstituteQuery("");
    setAssignFromDate("");
    setAssignToDate("");
    setEditingReplacementId(null);
  };

  const saveAssign = async () => {
    if (!assignAccountUserId || !assignSubstitute || !assignFromDate || !assignToDate) return;

    const replacedMember = membersWithLink.find(
      (m) => String(m.linkId ?? m.accountUserId) === String(assignAccountUserId),
    );
    if (!replacedMember?.linkId && !replacedMember?.accountUserId) {
      toast.error("اختر موظفاً مرتبطاً بالأكونت على السيرفر");
      return;
    }
    const accountUserId = replacedMember.linkId ?? replacedMember.accountUserId;

    setAssignSaving(true);
    try {
      const payload = {
        account_user_id: accountUserId,
        replacement_sale_id: assignSubstitute,
        start_date: assignFromDate,
        end_date: assignToDate,
      };
      if (editingReplacementId) {
        await updateAccountReplacement(editingReplacementId, payload);
        toast.success("تم تحديث البديل");
      } else {
        await createAccountReplacement(payload);
        toast.success("تم تعيين البديل للفترة المحددة");
      }
      resetAssignForm();
      setShowAssign(false);
      await reloadAssignments();
    } catch (err) {
      toast.error(err.message || "فشل حفظ البديل");
    } finally {
      setAssignSaving(false);
    }
  };

  const startEditAssignment = async (row) => {
    if (!row?.apiId && !row?.id) return;
    const id = row.apiId ?? row.id;
    setShowAssign(true);
    setEditingReplacementId(id);
    try {
      const fresh = await fetchAccountReplacement(id);
      setAssignAccountUserId(String(fresh.account_user_id ?? row.accountUserId ?? ""));
      const subId = String(fresh.replacement_sale_id ?? row.replacementSaleId ?? "");
      setAssignSubstitute(subId);
      const subUser = searchableUsers.find((u) => String(u.uid ?? u.id) === subId);
      setSubstituteQuery(subUser?.fullName || subUser?.name || row.substituteName || "");
      setAssignFromDate(
        mapReplacementToUiRow(fresh, displayMembers, existingSales).fromDate,
      );
      setAssignToDate(
        mapReplacementToUiRow(fresh, displayMembers, existingSales).toDate,
      );
    } catch {
      setAssignAccountUserId(String(row.accountUserId ?? ""));
      const subId = String(row.replacementSaleId ?? row.substituteId ?? "");
      setAssignSubstitute(subId);
      setSubstituteQuery(row.substituteName || "");
      setAssignFromDate(row.fromDate ?? "");
      setAssignToDate(row.toDate ?? "");
    }
  };

  const removeAssignment = async (row) => {
    const id = row?.apiId ?? row?.id;
    if (!id) return;
    setAssignSaving(true);
    try {
      await deleteAccountReplacement(id);
      toast.success("تم حذف البديل");
      if (String(editingReplacementId) === String(id)) {
        resetAssignForm();
        setShowAssign(false);
      }
      await reloadAssignments();
    } catch (err) {
      toast.error(err.message || "فشل حذف البديل");
    } finally {
      setAssignSaving(false);
    }
  };

  const accountDraft = {
    accountName: account?.accountName ?? "",
    accountNumber: normalizeAccountPhoneForInput(account?.accountNumber ?? ""),
    apiAccountId: account?.apiAccountId ?? null,
  };

  return (
    <>
      <AppModal
        isOpen={isOpen}
        onClose={onClose}
        title="تفاصيل الأكونت"
        subtitle={accountName}
        size="xl"
      >
        <div className="space-y-5 text-right" dir="rtl">
          <div className="rounded-xl border border-gray-100 bg-gray-50/70 p-4 flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#9C6402] to-[#E6C76A] flex items-center justify-center text-white font-bold shrink-0">
              {(accountName?.trim()?.[0] || "#").toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-bold text-gray-800 truncate">{accountName}</p>
              <p className="text-xs text-gray-500 mt-0.5" dir="ltr">{accountPhone || "—"}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs text-gray-500 bg-white border border-gray-200 rounded-full px-3 py-1">
                {displayMembers.length} موظف
              </span>
              {canAddEmployee && (
                <button
                  type="button"
                  onClick={() => {
                    setAddEmployeeError("");
                    setShowAddPopup(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#4a4644] hover:bg-black text-white text-xs font-bold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  إضافة موظف
                </button>
              )}
            </div>
          </div>

          <div>
            <h4 className="text-sm font-bold text-gray-800 mb-3">الموظفين داخل الأكونت</h4>

            {displayMembers.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-8">لا يوجد موظفين داخل هذا الأكونت</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-gray-100">
                <table className="w-full text-sm text-right">
                  <thead className="bg-gray-50 border-b border-gray-100">
                    <tr>
                      <th className="px-4 py-3 text-xs font-semibold text-gray-500">#</th>
                      <th className="px-4 py-3 text-xs font-semibold text-gray-500">الاسم</th>
                      <th className="px-4 py-3 text-xs font-semibold text-gray-500">رقم الهاتف</th>
                      <th className="px-4 py-3 text-xs font-semibold text-gray-500">البريد الإلكتروني</th>
                      <th className="px-4 py-3 text-xs font-semibold text-gray-500">كلمة المرور</th>
                      <th className="px-4 py-3 text-xs font-semibold text-gray-500">الدور</th>
                      <th className="px-4 py-3 text-xs font-semibold text-gray-500">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 bg-white">
                    {displayMembers.map((member, index) => (
                      <tr key={member.uid ?? member.id} className="hover:bg-gray-50/60">
                        <td className="px-4 py-3 text-gray-400 text-xs">{index + 1}</td>
                        <td className="px-4 py-3 font-medium text-gray-800 whitespace-nowrap">
                          {member.fullName || "—"}
                        </td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap" dir="ltr">
                          {member.phone || "—"}
                        </td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap" dir="ltr">
                          {member.email || "—"}
                        </td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                          <PasswordDisplay value={getMemberPassword(member)} />
                        </td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                          {getRoleLabel(member.role, roles)}
                        </td>
                        <td className="px-4 py-3">
                          {canDeleteEmployee && (
                            <button
                              type="button"
                              onClick={() => setConfirmDelete(member)}
                              className="inline-flex items-center gap-1 text-xs text-red-500 hover:text-red-700 font-medium"
                              title="حذف الموظف"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              حذف
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="border-t border-gray-200 pt-4 space-y-3">
            <button
              type="button"
              onClick={() => setShowAssign((v) => !v)}
              className="text-sm font-bold text-[#9C6402] hover:text-[#7a4f02] tracking-wide"
            >
              بديل مؤقت (Assign to)
            </button>

            {!useReplacementsApi && (
              <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
                أضف موظفين للأكونت عبر API لاستخدام البديل المؤقت.
              </p>
            )}

            {showAssign && useReplacementsApi && (
              <div className="rounded-xl border border-amber-100 bg-[#faf7f0] p-4 space-y-3">
                {editingReplacementId && (
                  <p className="text-xs font-semibold text-[#9C6402]">تعديل بديل #{editingReplacementId}</p>
                )}

                <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                  <span className="text-xs font-semibold text-gray-500 shrink-0 sm:w-20">المستخدم</span>
                  <div className="relative flex-1">
                    <select
                      value={assignAccountUserId}
                      onChange={(e) => setAssignAccountUserId(e.target.value)}
                      className="w-full h-10 border border-gray-200 rounded-xl px-3 text-sm text-right focus:border-[#c9a84c] focus:outline-none bg-white appearance-none"
                    >
                      <option value="">اختر موظف الأكونت...</option>
                      {membersWithLink.map((m) => (
                        <option key={m.linkId ?? m.accountUserId} value={String(m.linkId ?? m.accountUserId)}>
                          {m.fullName || m.name || "—"}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                  <span className="text-xs font-semibold text-gray-500 shrink-0 sm:w-20">بديل</span>
                  <UserSearchInput
                    users={searchableUsers}
                    value={substituteQuery}
                    selected={selectedSubstituteUser}
                    disabled={assignSaving}
                    onChange={setSubstituteQuery}
                    onSelect={(u) => {
                      if (!u) {
                        setAssignSubstitute("");
                        return;
                      }
                      setAssignSubstitute(String(u.uid ?? u.id));
                    }}
                  />
                </div>

                {/* الفترة: من / إلى */}
                <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-start">
                  <span className="text-xs font-semibold text-gray-500 shrink-0 sm:w-20 sm:pt-2.5">الفترة</span>
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <DateTimeClickInput
                      label="من"
                      value={assignFromDate}
                      onChange={setAssignFromDate}
                    />
                    <DateTimeClickInput
                      label="إلى"
                      value={assignToDate}
                      min={assignFromDate || undefined}
                      onChange={setAssignToDate}
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  {editingReplacementId && (
                    <button
                      type="button"
                      onClick={() => {
                        resetAssignForm();
                        setShowAssign(false);
                      }}
                      className="px-4 py-2 rounded-xl border border-gray-200 text-gray-600 text-sm"
                    >
                      إلغاء التعديل
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={saveAssign}
                    disabled={
                      assignSaving
                      || !assignAccountUserId
                      || !assignSubstitute
                      || !assignFromDate
                      || !assignToDate
                    }
                    className="px-5 py-2 rounded-xl bg-gradient-to-l from-[#9C6402] to-[#E6C76A] text-white text-sm font-bold disabled:opacity-50"
                  >
                    {assignSaving ? "جاري الحفظ..." : editingReplacementId ? "تحديث" : "حفظ"}
                  </button>
                </div>
              </div>
            )}

            {assignmentsLoading && (
              <p className="text-xs text-gray-400 text-center py-2">جاري تحميل البدائل...</p>
            )}

            {!assignmentsLoading && assignments.length > 0 && (
              <div className="rounded-xl border border-gray-100 overflow-hidden">
                <table className="w-full text-sm text-right">
                  <thead className="bg-gray-50 border-b border-gray-100">
                    <tr>
                      <th className="px-3 py-2 text-xs font-semibold text-gray-500">المستخدم</th>
                      <th className="px-3 py-2 text-xs font-semibold text-gray-500">البديل</th>
                      <th className="px-3 py-2 text-xs font-semibold text-gray-500">من</th>
                      <th className="px-3 py-2 text-xs font-semibold text-gray-500">إلى</th>
                      <th className="px-3 py-2 text-xs font-semibold text-gray-500">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {assignments.map((a) => (
                      <tr key={a.id}>
                        <td className="px-3 py-2 font-medium text-gray-800">{a.userName}</td>
                        <td className="px-3 py-2 text-gray-600 text-xs">{a.substituteName || a.replacementSaleId || "—"}</td>
                        <td className="px-3 py-2 text-gray-600 text-xs whitespace-nowrap">
                          {a.fromDate
                            ? new Date(a.fromDate).toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" })
                            : "—"}
                        </td>
                        <td className="px-3 py-2 text-gray-600 text-xs whitespace-nowrap">
                          {a.toDate
                            ? new Date(a.toDate).toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" })
                            : "—"}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2 justify-end">
                            <button
                              type="button"
                              onClick={() => startEditAssignment(a)}
                              disabled={assignSaving}
                              className="inline-flex items-center gap-1 text-xs text-[#9C6402] hover:text-[#7a4f02]"
                              title="تعديل"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              تعديل
                            </button>
                            <button
                              type="button"
                              onClick={() => removeAssignment(a)}
                              disabled={assignSaving}
                              className="text-xs text-red-500 hover:text-red-700 disabled:opacity-50"
                            >
                              حذف
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </AppModal>

      <AppModal
        isOpen={showAddPopup}
        onClose={() => {
          setShowAddPopup(false);
          setAddEmployeeError("");
        }}
        title="إضافة موظف"
        subtitle={accountName}
        isSubmitting={submitting}
        size="lg"
        zIndex={10050}
      >
        <AccountWizardForm
          mode="user"
          accountDraft={accountDraft}
          existingSales={existingSales}
          accountMeta={accountMeta}
          roles={roles}
          rolesReady={rolesReady}
          defaultRoleId={defaultRoleId}
          loading={submitting}
          submitError={addEmployeeError}
          blockedMemberSaleIds={blockedMemberSaleIds}
          onSubmit={async (form) => {
            const ok = await onAddEmployeeSubmit?.(form, {
              onError: setAddEmployeeError,
            });
            if (ok) {
              setShowAddPopup(false);
              setAddEmployeeError("");
            }
          }}
          onCancel={() => {
            setShowAddPopup(false);
            setAddEmployeeError("");
          }}
        />
      </AppModal>

      <AppModal
        isOpen={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title="حذف موظف"
        size="sm"
        zIndex={10050}
      >
        <div className="space-y-4 text-right" dir="rtl">
          <p className="text-sm text-gray-600">
            هل أنت متأكد من حذف الموظف
            {" "}
            <span className="font-bold text-gray-800">{confirmDelete?.fullName}</span>
            ؟
          </p>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDelete(null)}
              className="px-5 py-2.5 border border-gray-200 text-gray-600 text-sm rounded-xl hover:bg-gray-50"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={async () => {
                const member = confirmDelete;
                setConfirmDelete(null);
                await onRemoveMember?.(member, account);
              }}
              className="px-5 py-2.5 bg-red-600 text-white text-sm font-bold rounded-xl hover:bg-red-700"
            >
              حذف
            </button>
          </div>
        </div>
      </AppModal>
    </>
  );
}
