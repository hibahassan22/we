import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, Save, GripVertical } from "lucide-react";
import { usePermissions } from "../hooks/usePermissions.js";
import { API_PERM } from "../lib/apiPermissionIds.js";
import { fetchRoles } from "../services/roleService.js";
import { useToast } from "../lib/toast";
import {
  loadApprovalChains,
  saveApprovalChains,
  createEmptyApprover,
} from "../lib/approvalChains.js";
import { modalInputClass } from "./ui/AppModal";

export default function AuthorizationsPage() {
  const toast = useToast();
  const { canId } = usePermissions();
  const canEdit = canId(API_PERM.SURANCE_ADD);
  const [roles, setRoles] = useState([]);
  const [rolesLoading, setRolesLoading] = useState(true);
  const [chains, setChains] = useState(() => loadApprovalChains());
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setRolesLoading(true);
    fetchRoles()
      .then((list) => {
        if (!cancelled) setRoles(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (!cancelled) setRoles([]);
      })
      .finally(() => {
        if (!cancelled) setRolesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const updateChain = useCallback((typeId, updater) => {
    setChains((prev) =>
      prev.map((c) => (c.typeId === typeId ? updater(c) : c)),
    );
    setDirty(true);
  }, []);

  const setApproverRole = (typeId, approverId, roleId) => {
    const role = roles.find((r) => String(r.id) === String(roleId));
    updateChain(typeId, (chain) => ({
      ...chain,
      approvers: chain.approvers.map((a) =>
        a.id === approverId
          ? { ...a, roleId: roleId ? String(roleId) : "", roleName: role?.name || "" }
          : a,
      ),
    }));
  };

  const addApprover = (typeId) => {
    updateChain(typeId, (chain) => ({
      ...chain,
      approvers: [...chain.approvers, createEmptyApprover()],
    }));
  };

  const removeApprover = (typeId, approverId) => {
    updateChain(typeId, (chain) => {
      if (chain.approvers.length <= 1) {
        return {
          ...chain,
          approvers: [{ ...chain.approvers[0], roleId: "", roleName: "" }],
        };
      }
      return {
        ...chain,
        approvers: chain.approvers.filter((a) => a.id !== approverId),
      };
    });
  };

  const handleSave = () => {
    setSaving(true);
    try {
      saveApprovalChains(chains);
      setDirty(false);
      toast.success("تم حفظ الاعتمادات");
    } catch (err) {
      toast.error(err.message || "فشل الحفظ");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full space-y-5 pb-8" dir="rtl">
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="text-right">
          <h1 className="text-xl font-bold text-gray-800">الاعتمادات</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            حدّدي سلسلة المعتمدين لكل نوع طلب — أضيفي معتمد جديد في أي وقت
          </p>
        </div>
        {canEdit && (
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !dirty}
          className="inline-flex items-center gap-2 self-start sm:self-auto px-4 py-2.5 rounded-xl bg-[#c9a84c] hover:bg-[#b8973d] text-white text-sm font-bold disabled:opacity-50 transition-colors"
        >
          <Save className="w-4 h-4" />
          {saving ? "جاري الحفظ..." : "حفظ"}
        </button>
        )}
      </div>

      {!canEdit && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-xl px-4 py-2.5 text-right">
          لديك صلاحية عرض الاعتمادات فقط. لتعديل السلاسل أو الحفظ، فعّلي صلاحية «اضافة اعتماد» للدور.
        </p>
      )}

      <div className="space-y-4">
        {chains.map((chain) => (
          <div
            key={chain.typeId}
            className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-gray-100 bg-[#faf9f7] flex items-center justify-between gap-3">
              <div className="text-right min-w-0">
                <h3 className="text-sm font-bold text-gray-800">{chain.label}</h3>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  {chain.approvers.length} مستوى اعتماد
                </p>
              </div>
              {canEdit && (
              <button
                type="button"
                onClick={() => addApprover(chain.typeId)}
                className="inline-flex items-center gap-1.5 shrink-0 px-3 py-2 rounded-xl border border-[#c9a84c]/40 text-[#9C6402] bg-[#faf7f0] hover:bg-[#f3ead4] text-xs font-bold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                إضافة معتمد
              </button>
              )}
            </div>

            <div className="p-4 sm:p-5">
              <div className="flex flex-wrap items-stretch gap-3">
                {chain.approvers.map((approver, index) => (
                  <div
                    key={approver.id}
                    className="flex-1 min-w-[220px] max-w-full sm:max-w-[280px] rounded-xl border border-gray-100 bg-gray-50/60 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-gray-400">
                        <GripVertical className="w-3.5 h-3.5" />
                        <span className="text-xs font-bold text-gray-700">
                          المعتمد {index + 1}
                        </span>
                      </div>
                      {canEdit && (
                      <button
                        type="button"
                        onClick={() => removeApprover(chain.typeId, approver.id)}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors"
                        title={chain.approvers.length <= 1 ? "مسح الدور" : "حذف المعتمد"}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      )}
                    </div>
                    <select
                      value={approver.roleId}
                      onChange={(e) => setApproverRole(chain.typeId, approver.id, e.target.value)}
                      disabled={rolesLoading || !canEdit}
                      className={`${modalInputClass} text-sm`}
                    >
                      <option value="">
                        {rolesLoading ? "جاري تحميل الأدوار..." : "اختر الدور"}
                      </option>
                      {roles.map((role) => (
                        <option key={role.id} value={String(role.id)}>
                          {role.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}

                {canEdit && (
                <button
                  type="button"
                  onClick={() => addApprover(chain.typeId)}
                  className="min-w-[140px] flex-1 sm:flex-none sm:w-[140px] rounded-xl border-2 border-dashed border-gray-200 text-gray-400 hover:border-[#c9a84c] hover:text-[#9C6402] hover:bg-[#faf7f0] transition-colors flex flex-col items-center justify-center gap-1 py-4"
                >
                  <Plus className="w-5 h-5" />
                  <span className="text-xs font-bold">معتمد {chain.approvers.length + 1}</span>
                </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
