/**
 * اختبار منطق اختيار الأكونت عند تسجيل الدخول (بدون credentials حية).
 * تشغيل: node scripts/testAccountLoginPickLogic.mjs
 */
import { pathToFileURL } from "url";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const decisionUrl = pathToFileURL(path.join(__dirname, "../src/lib/accountLoginDecision.js")).href;
const { decideAccountLoginMode } = await import(decisionUrl);

function assert(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`OK: ${msg}`);
}

const accountsTwo = [
  { id: 1, name: "أكونت أ", isReplacement: false, badge: "عضو أساسي" },
  { id: 9, name: "أكونت ب", isReplacement: true, badge: "عضو مؤقت" },
];

// كان البج: الأدمن يتخطى الاختيار حتى لو في أكتر من أكونت
{
  const decision = decideAccountLoginMode({
    accounts: accountsTwo,
    privilegedSkipAccount: true, // ادمن / مدير خدمة عملاء
  });
  assert(decision.mode === "pick", "أدمن + أكتر من أكونت → mode=pick (مش done)");
  assert(decision.accounts.length === 2, "القائمة فيها أكونتين");
  assert(decision.accounts.some((a) => a.isReplacement), "يبان عضو مؤقت");
  assert(decision.accounts.some((a) => !a.isReplacement), "يبان عضو أساسي");
}

{
  const decision = decideAccountLoginMode({
    accounts: [],
    privilegedSkipAccount: true,
  });
  assert(decision.mode === "done" && decision.reason === "privileged", "أدمن بدون أكونتات → done/privileged");
}

{
  const decision = decideAccountLoginMode({
    accounts: [accountsTwo[0]],
    privilegedSkipAccount: true,
  });
  assert(decision.mode === "done" && decision.reason === "privileged", "أدمن + أكونت واحد → done/privileged");
}

{
  const decision = decideAccountLoginMode({
    accounts: [accountsTwo[0]],
    privilegedSkipAccount: false,
  });
  assert(decision.mode === "done" && decision.reason === "single_account", "موظف + أكونت واحد → single_account");
  assert(String(decision.account.id) === "1", "account id صحيح");
}

{
  const decision = decideAccountLoginMode({
    accounts: [],
    privilegedSkipAccount: false,
  });
  assert(decision.mode === "done" && decision.reason === "no_account", "موظف بدون أكونت → no_account");
}

{
  const decision = decideAccountLoginMode({
    accounts: accountsTwo,
    privilegedSkipAccount: false,
  });
  assert(decision.mode === "pick", "موظف عادي + أكتر من أكونت → pick");
}

console.log("\nAll account-login pick logic tests passed.");
