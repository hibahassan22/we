/**
 * يحاكي اكتشاف أكونتات تسجيل الدخول من بيانات الـ API العامة (بدون password).
 * تشغيل: node scripts/testDiscoverLoginAccounts.mjs
 */
const API = "https://drivo1.elmoroj.com/api";
const SALE_ID = "abc4565s";
const SALE_EMAIL = "hhmahmoud68@gmail.com";

function list(v) {
  if (Array.isArray(v)) return v;
  if (Array.isArray(v?.data?.data)) return v.data.data;
  if (Array.isArray(v?.data)) return v.data;
  return [];
}

function membershipBadge(isReplacement) {
  return isReplacement ? "عضو مؤقت" : "عضو أساسي";
}

async function fetchJson(path) {
  const res = await fetch(`${API}${path}`, { headers: { Accept: "application/json" } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} HTTP ${res.status}`);
  return list(json);
}

function discover(sale, salesRows, replacements, accounts) {
  const saleId = String(sale.id);
  const email = String(sale.email || "").toLowerCase();
  const nameById = new Map(
    accounts.map((a) => [String(a.id), String(a.name ?? a.account_name ?? "").trim()]),
  );
  const byAccountId = new Map();

  const addAccount = (accountId, { isReplacement = false, badge = null } = {}) => {
    if (accountId == null || accountId === "") return;
    const key = String(accountId);
    if (byAccountId.has(key)) {
      const prev = byAccountId.get(key);
      if (prev.isReplacement && !isReplacement) {
        byAccountId.set(key, { ...prev, isReplacement: false, badge: membershipBadge(false) });
      }
      return;
    }
    byAccountId.set(key, {
      id: accountId,
      name: nameById.get(key) || `أكونت #${accountId}`,
      isReplacement,
      badge: badge || membershipBadge(isReplacement),
    });
  };

  for (const row of salesRows) {
    if (String(row?.sale_id ?? "").trim() !== saleId) continue;
    addAccount(row?.account_id, { isReplacement: false });
  }

  for (const rep of replacements) {
    const status = String(rep?.status ?? "").trim();
    if (/expired|منته/i.test(status)) continue;

    const repUser = rep?.replacement_user ?? rep?.replacement_sale ?? null;
    const repSaleId = String(
      rep?.replacement_sale_id ?? (repUser && typeof repUser === "object" ? repUser.id : "") ?? "",
    ).trim();
    const repEmail = String(repUser?.email ?? "").trim().toLowerCase();
    const matches =
      (saleId && repSaleId === saleId) || (email && repEmail && repEmail === email);
    if (!matches) continue;

    const accountUserId = String(rep?.account_user_id ?? "").trim();
    const memberRow = salesRows.find(
      (r) => String(r?.account_user_id ?? "").trim() === accountUserId,
    );
    const accountId = rep?.account_id ?? memberRow?.account_id ?? null;
    if (accountId == null || accountId === "") continue;

    const isUpcoming = /upcoming|pending|قادم|قريب/i.test(status);
    addAccount(accountId, {
      isReplacement: true,
      badge: isUpcoming ? "عضو مؤقت (قريباً)" : membershipBadge(true),
    });
  }

  return [...byAccountId.values()].sort((a, b) => Number(a.id) - Number(b.id));
}

const [salesRows, replacements, accounts] = await Promise.all([
  fetchJson("/account-sales"),
  fetchJson("/account-replacements"),
  fetchJson("/accounts"),
]);

const found = discover(
  { id: SALE_ID, email: SALE_EMAIL },
  salesRows,
  replacements,
  accounts,
);

console.log("discovered accounts for mona:", JSON.stringify(found, null, 2));

if (found.length < 2) {
  console.error("FAIL: expected >= 2 accounts (primary + upcoming replacement)");
  process.exit(1);
}

const hasPrimary = found.some((a) => !a.isReplacement);
const hasTemp = found.some((a) => a.isReplacement);
if (!hasPrimary || !hasTemp) {
  console.error("FAIL: need both primary and temporary");
  process.exit(1);
}

console.log("PASS: pick screen should show", found.length, "accounts");
