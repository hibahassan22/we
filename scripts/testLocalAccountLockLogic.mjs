/**
 * محاكاة قفل localStorage (نفس منطق accountLocalSessionLock)
 * node scripts/testLocalAccountLockLogic.mjs
 */

function isSameSaleUser(active, sale) {
  const saleKeys = new Set();
  for (const v of [sale.id, sale.uid, sale.user_id, sale.sales_id]) {
    if (v != null && v !== "") saleKeys.add(String(v).trim());
  }
  const activeKeys = [active.userId, active.userUid]
    .filter((v) => v != null && v !== "")
    .map((v) => String(v).trim());
  return activeKeys.some((k) => saleKeys.has(k));
}

function assertAvailable(store, accountIds, sale) {
  for (const accountId of accountIds) {
    const key = `active_account_${accountId}`;
    const active = store.get(key);
    if (!active) continue;
    if (isSameSaleUser(active, sale)) continue;
    throw new Error("ACCOUNT_SESSION_ACTIVE");
  }
}

function claim(store, accountIds, sale) {
  const payload = {
    userId: String(sale.id),
    userName: sale.name,
    email: sale.email,
  };
  for (const accountId of accountIds) {
    const key = `active_account_${accountId}`;
    const active = store.get(key);
    if (active && !isSameSaleUser(active, sale)) {
      throw new Error("ACCOUNT_SESSION_ACTIVE");
    }
    store.set(key, payload);
  }
}

const store = new Map();
const accountIds = ["3"];
const saleA = { id: "abcldpjemg00", name: "لالا", email: "a@test.com" };
const saleB = { id: "abcmb8vrg1df", name: "عع", email: "b@test.com" };

claim(store, accountIds, saleA);
try {
  assertAvailable(store, accountIds, saleB);
  claim(store, accountIds, saleB);
  console.error("FAIL: second user should be blocked");
  process.exit(1);
} catch (e) {
  if (e.message !== "ACCOUNT_SESSION_ACTIVE") throw e;
  console.log("OK: second user blocked on same account_id");
}
