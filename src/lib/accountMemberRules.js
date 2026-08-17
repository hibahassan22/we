export const MEMBER_IN_OTHER_ACCOUNT_MESSAGE =
  "هذا الموظف مضاف بالفعل داخل أكونت آخر. يمكنك تعيينه كبديل مؤقت فقط من «بديل مؤقت».";

export const MEMBER_ALREADY_IN_THIS_ACCOUNT_MESSAGE =
  "هذا الموظف موجود بالفعل داخل هذا الأكونت.";

/** @param {string|null} excludeAccountId الأكونت الذي نحاول الإضافة إليه */
export function findMemberAccountConflict({
  saleId,
  accounts = [],
  excludeAccountId = null,
}) {
  const id = String(saleId ?? "").trim();
  if (!id) return null;
  const targetId = excludeAccountId != null ? String(excludeAccountId) : null;

  for (const acc of accounts) {
    const accId = acc?.apiAccountId != null ? String(acc.apiAccountId) : null;
    if (!accId) continue;

    const members = acc?.members ?? [];
    const hit = members.find((m) => String(m.uid ?? m.id) === id);
    if (!hit) continue;

    if (targetId && accId === targetId) {
      return {
        type: "same",
        saleId: id,
        accountId: accId,
        accountName: acc.accountName ?? "",
      };
    }
    return {
      type: "other",
      saleId: id,
      accountId: accId,
      accountName: acc.accountName ?? acc.accountLabel ?? "",
      accountKey: acc.accountKey,
    };
  }
  return null;
}

export function assertCanAddMemberToAccount(options) {
  const conflict = findMemberAccountConflict(options);
  if (!conflict) return;
  const err = new Error(
    conflict.type === "same"
      ? MEMBER_ALREADY_IN_THIS_ACCOUNT_MESSAGE
      : MEMBER_IN_OTHER_ACCOUNT_MESSAGE,
  );
  err.code = "MEMBER_ACCOUNT_CONFLICT";
  err.conflict = conflict;
  throw err;
}

export function isMemberAccountConflictError(err) {
  if (!err) return false;
  if (err.code === "MEMBER_ACCOUNT_CONFLICT" || err.code === "MEMBER_ALREADY_IN_ACCOUNT") {
    return true;
  }
  const msg = String(err.message ?? "").toLowerCase();
  return (
    msg.includes("already exists in this account")
    || msg.includes("موجود بالفعل داخل هذا الأكونت")
    || msg.includes("أكونت")
    || (msg.includes("account") && msg.includes("member"))
  );
}

/** sale_ids الموجودين كأعضاء في أي أكونت (لا يُضافون كعضو مرة أخرى) */
export function buildBlockedMemberSaleIds(accounts = []) {
  const blocked = new Set();
  for (const acc of accounts) {
    for (const m of acc?.members ?? []) {
      const saleId = String(m.uid ?? m.id);
      if (saleId) blocked.add(saleId);
    }
  }
  return blocked;
}
