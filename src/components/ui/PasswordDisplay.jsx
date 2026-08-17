import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import PasswordStrengthMeter, { PasswordStrengthBadge } from "./PasswordStrengthMeter.jsx";

export default function PasswordDisplay({ value, className = "", showStrength = true }) {
  const [visible, setVisible] = useState(false);
  const pass = String(value ?? "").trim();
  const hasValue = Boolean(pass);

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="flex items-center justify-between gap-2" dir="ltr">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-xs text-gray-700 truncate">
            {hasValue ? (visible ? pass : "••••••••") : "—"}
          </span>
          {hasValue && showStrength && <PasswordStrengthBadge password={pass} />}
        </div>
        {hasValue && (
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            className="text-gray-400 hover:text-gray-600 shrink-0"
            title={visible ? "إخفاء" : "إظهار"}
          >
            {visible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>
      {hasValue && showStrength && <PasswordStrengthMeter password={pass} />}
    </div>
  );
}
