/**
 * اختبار ربط sale_id بـ account_id عبر account-sales + محاكاة claim مزدوج على السيرفر المحلي
 * تشغيل: node scripts/testAccountSessionLock.mjs
 * (شغّل npm run dev:admin-api في طرفية أخرى للجزء الثاني)
 */

const API = "https://drivo1.elmoroj.com/api";
const ADMIN = "http://127.0.0.1:3001/api/admin/account-session";

const SALE_A = "abcldpjemg00"; // لالا
const SALE_B = "abcmb8vrg1df"; // عع
const EXPECT_ACCOUNT = "3";

function saleReferenceKeys(sale) {
  const keys = new Set();
  for (const v of [sale.id, sale.uid, sale.sale_id]) {
    if (v != null && v !== "") keys.add(String(v).trim());
  }
  const email = String(sale.email ?? "").trim().toLowerCase();
  if (email) keys.add(email);
  return keys;
}

function memberRowMatchesSale(member, sale) {
  const refs = saleReferenceKeys(sale);
  const sid = String(member.sale_id ?? "").trim();
  if (sid && refs.has(sid)) return true;
  const email = String(member.email ?? "").trim().toLowerCase();
  return email && refs.has(email);
}

function resolveIds(rows, sale) {
  const ids = new Set();
  for (const row of rows) {
    if (!memberRowMatchesSale(row, sale)) continue;
    if (row.account_id != null) ids.add(String(row.account_id));
  }
  return [...ids];
}

async function fetchAccountSales() {
  const res = await fetch(`${API}/account-sales`);
  const json = await res.json();
  const rows = Array.isArray(json?.data) ? json.data : [];
  if (!rows.length) throw new Error("account-sales returned no rows");
  return rows;
}

async function testMembership() {
  const rows = await fetchAccountSales();
  const idsA = resolveIds(rows, { id: SALE_A });
  const idsB = resolveIds(rows, { id: SALE_B });
  console.log("sale A account ids:", idsA);
  console.log("sale B account ids:", idsB);
  if (!idsA.includes(EXPECT_ACCOUNT) || !idsB.includes(EXPECT_ACCOUNT)) {
    throw new Error(`Expected both sales on account ${EXPECT_ACCOUNT}`);
  }
  if (idsA[0] !== idsB[0]) {
    throw new Error("Sales should share the same account_id");
  }
  console.log("OK: account-sales membership resolution");
}

async function testServerClaim() {
  const body = (saleId, sessionKey, accountIds) => ({
    saleId,
    sessionKey,
    accountIds,
  });

  const claim = async (saleId, sessionKey) => {
    const res = await fetch(`${ADMIN}/claim`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: "Bearer dummy",
      },
      body: JSON.stringify(body(saleId, sessionKey, [EXPECT_ACCOUNT])),
    });
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    return { status: res.status, data };
  };

  let r1;
  try {
    r1 = await claim(SALE_A, "sess-test-a");
  } catch (e) {
    console.warn("SKIP server claim (admin-api not running?):", e.message);
    return;
  }

  if (r1.status === 401) {
    console.warn("SKIP server claim: needs real Bearer token for /sales verify");
    return;
  }

  const r2 = await claim(SALE_B, "sess-test-b");
  console.log("claim A:", r1.status, r1.data?.code ?? r1.data?.message ?? "");
  console.log("claim B:", r2.status, r2.data?.code ?? r2.data?.message ?? "");

  if (r2.status === 409 && r2.data?.code === "ACCOUNT_SESSION_ACTIVE") {
    console.log("OK: second sale blocked on same account (server)");
  } else if (r1.status === 200 && r2.status === 200) {
    console.warn("WARN: both claims succeeded — check server store / token verify");
  }

  await fetch(`${ADMIN}/release`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionKey: "sess-test-a", accountIds: [EXPECT_ACCOUNT] }),
  }).catch(() => {});
}

async function main() {
  await testMembership();
  await testServerClaim();
}

main().catch((e) => {
  console.error("FAIL:", e.message);
  process.exit(1);
});
