/** تقييم قوة كلمة المرور — 0 فارغ، 1 ضعيف … 4 قوي جداً */
export function getPasswordStrength(password) {
  const value = String(password ?? "");
  if (!value) {
    return { score: 0, label: "", color: "bg-gray-200", textClass: "text-gray-400" };
  }

  let score = 0;
  if (value.length >= 8) score += 1;
  if (value.length >= 12) score += 1;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
  if (/\d/.test(value)) score += 1;
  if (/[^A-Za-z0-9]/.test(value)) score += 1;

  // سقف 4
  score = Math.min(4, score);

  if (value.length < 8) {
    return { score: 1, label: "ضعيفة", color: "bg-red-500", textClass: "text-red-600" };
  }

  if (score <= 2) {
    return { score: 2, label: "متوسطة", color: "bg-amber-500", textClass: "text-amber-600" };
  }

  if (score === 3) {
    return { score: 3, label: "قوية", color: "bg-emerald-500", textClass: "text-emerald-600" };
  }

  return { score: 4, label: "قوية جداً", color: "bg-emerald-600", textClass: "text-emerald-700" };
}
