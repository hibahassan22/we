/** سطر تتبع الموظف (sale_id) والأكونت (account_id) في سجل النشاطات */
export default function ActivityLogActorMeta({ actor, className = "" }) {
  if (!actor) return null;
  const { employeeLabel, accountLabel } = actor;
  const hasEmployee = Boolean(employeeLabel);
  const hasAccount = Boolean(accountLabel);

  if (!hasEmployee && !hasAccount) return null;

  return (
    <div className={`flex flex-col items-end gap-0.5 mt-1 ${className}`}>
      {hasEmployee && (
        <p className="text-[11px] text-gray-500">
          الموظف:{" "}
          <span className="text-gray-700 font-medium">{employeeLabel}</span>
        </p>
      )}
      {hasAccount && (
        <p className="text-[11px] text-gray-500">
          الأكونت:{" "}
          <span className="text-gray-700 font-medium">{accountLabel}</span>
        </p>
      )}
    </div>
  );
}
