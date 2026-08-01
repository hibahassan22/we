/** سلسلة الاعتمادات — تخزين محلي مرن حتى يتوفر API */

const STORAGE_KEY = "drivo_approval_chains";

export const APPROVAL_FLOW_TYPES = [
  { id: "refund_requests", label: "طلبات الاسترداد" },
  { id: "withdrawal_requests", label: "طلبات السحب" },
  { id: "payment_requests", label: "طلبات الدفعات" },
  { id: "passenger_requests", label: "طلبات الركاب" },
  { id: "trip_edit", label: "تعديل رحلة" },
];

function defaultChains() {
  return APPROVAL_FLOW_TYPES.map((t) => ({
    typeId: t.id,
    label: t.label,
    approvers: [{ id: crypto.randomUUID(), roleId: "", roleName: "" }],
  }));
}

export function loadApprovalChains() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultChains();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.length) return defaultChains();

    const byId = new Map(parsed.map((c) => [c.typeId, c]));
    return APPROVAL_FLOW_TYPES.map((t) => {
      const existing = byId.get(t.id);
      if (!existing) {
        return {
          typeId: t.id,
          label: t.label,
          approvers: [{ id: crypto.randomUUID(), roleId: "", roleName: "" }],
        };
      }
      const approvers = Array.isArray(existing.approvers) && existing.approvers.length
        ? existing.approvers.map((a) => ({
            id: a.id || crypto.randomUUID(),
            roleId: a.roleId != null ? String(a.roleId) : "",
            roleName: a.roleName || "",
          }))
        : [{ id: crypto.randomUUID(), roleId: "", roleName: "" }];
      return { typeId: t.id, label: t.label, approvers };
    });
  } catch {
    return defaultChains();
  }
}

export function saveApprovalChains(chains) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(chains));
}

export function createEmptyApprover() {
  return { id: crypto.randomUUID(), roleId: "", roleName: "" };
}
