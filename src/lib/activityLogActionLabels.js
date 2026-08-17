/** أنواع نشاطات النظام — مفتاح API → تسمية عربية للفلتر والعرض */
export const ACTIVITY_ACTION_LABELS = {
  create_trip: "إنشاء رحلة",
  edit_trip: "تعديل رحلة",
  update_trip: "تعديل رحلة",
  update_trip_request: "طلب تعديل رحلة",
  trip_edit_approved: "موافقة على تعديل رحلة",
  trip_edit_rejected: "رفض تعديل رحلة",
  delete_trip: "حذف رحلة",
  approve_trip: "موافقة على رحلة",
  reject_trip: "رفض رحلة",

  trip_payment: "دفعة رحلة",
  trip_payment_approved: "موافقة على دفعة",
  payment_approved: "موافقة على دفعة",
  add_payment: "إضافة دفعة",

  driver_assignment: "إسناد سائق",
  assign_driver: "إسناد سائق",
  unassign_driver: "إلغاء إسناد سائق",
  driver_created: "إضافة سائق",
  create_driver: "إضافة سائق",
  update_driver: "تعديل بيانات سائق",
  driver_updated: "تعديل بيانات سائق",
  driver_deleted: "حذف سائق",
  driver_violation: "شكوى / مخالفة سائق",

  customer_created: "إضافة عميل",
  customer_updated: "تعديل عميل",
  customer_deleted: "حذف عميل",

  refund: "استرداد",
  trip_refund: "استرداد رحلة",
  driver_refund: "استرداد رصيد سائق",
  driver_refund_request: "طلب استرداد رصيد",

  broker_withdraw: "سحب وسيط",
  status_changed: "تغيير الحالة",
  add_note: "ملاحظة",
  rating: "تقييم",
};

const KNOWN_ACTION_KEYS = Object.keys(ACTIVITY_ACTION_LABELS);

/** تسمية عربية لنوع النشاط — مع fallback من title أو المفتاح */
export function getActivityActionLabel(actionType, logTitle = "") {
  const key = String(actionType ?? "").trim();
  if (key && ACTIVITY_ACTION_LABELS[key]) return ACTIVITY_ACTION_LABELS[key];
  const title = String(logTitle ?? "").trim();
  if (title) return title;
  if (!key) return "نشاط";
  return key.replace(/_/g, " ");
}

/**
 * خيارات الفلتر بدون تكرار:
 * تسمية عربية واحدة لكل مجموعة مفاتيح (مثل driver_assignment / assign_driver).
 * value = التسمية العربية عشان الفلترة تشمل كل المرادفات.
 */
export function buildActivityActionFilterOptions(logs = []) {
  const fromLogs = (logs ?? [])
    .map((l) => String(l?.action_type ?? "").trim())
    .filter(Boolean);
  const keys = [...new Set([...KNOWN_ACTION_KEYS, ...fromLogs])];
  const byLabel = new Map();
  for (const key of keys) {
    const label = getActivityActionLabel(key);
    if (!label || byLabel.has(label)) continue;
    byLabel.set(label, { key: label, label });
  }
  const options = [...byLabel.values()].sort((a, b) =>
    a.label.localeCompare(b.label, "ar"),
  );
  return [{ key: "الكل", label: "الكل" }, ...options];
}

/** هل نوع السجل يطابق اختيار الفلتر (يدعم المرادفات بنفس الاسم العربي) */
export function activityActionMatchesFilter(actionType, actionFilter, logTitle = "") {
  if (!actionFilter || actionFilter === "الكل") return true;
  return getActivityActionLabel(actionType, logTitle) === actionFilter;
}
