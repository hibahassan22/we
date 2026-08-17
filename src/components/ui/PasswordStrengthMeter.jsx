import { getPasswordStrength } from "../../lib/passwordStrength.js";

/**
 * مؤشر قوة كلمة المرور — شريط تحت الحقل + تسمية.
 * يظهر فقط عندما يكون هناك نص في الحقل.
 */
export default function PasswordStrengthMeter({ password, className = "" }) {
  const value = String(password ?? "");
  if (!value) return null;

  const { score, label, color, textClass } = getPasswordStrength(value);
  const segments = [1, 2, 3, 4];

  return (
    <div className={`space-y-1.5 ${className}`} dir="rtl">
      <div className="flex items-center gap-1.5" dir="ltr">
        {segments.map((n) => (
          <div
            key={n}
            className={`h-1.5 flex-1 rounded-full transition-colors ${
              n <= score ? color : "bg-gray-200"
            }`}
          />
        ))}
      </div>
      <p className={`text-[11px] text-right font-medium ${textClass}`}>
        قوة كلمة المرور: {label}
      </p>
    </div>
  );
}

/** شارة صغيرة داخل حقل كلمة المرور */
export function PasswordStrengthBadge({ password, className = "" }) {
  const value = String(password ?? "");
  if (!value) return null;
  const { label, textClass } = getPasswordStrength(value);
  return (
    <span className={`text-[10px] font-bold whitespace-nowrap ${textClass} ${className}`}>
      {label}
    </span>
  );
}
