import { PERMISSIONS } from "./permissions.js";

/** تطبيع النص العربي للمقارنة */
export function normKey(value) {
  return String(value ?? "")
    .trim()
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/** صلاحيات الشريط الجانبي (module = sidebar) — perm:ID فقط */
const SIDEBAR_MAP = {
  [normKey("dashboard")]: [PERMISSIONS.DASHBOARD_NAV],
  [normKey("triplist")]: [PERMISSIONS.TRIPLIST_NAV],
  [normKey("trip add")]: [PERMISSIONS.TRIP_ADD_NAV],
  [normKey("drivers")]: [PERMISSIONS.DRIVERS_NAV],
  [normKey("clients")]: [PERMISSIONS.CLIENTS_NAV],
  [normKey("users")]: [PERMISSIONS.USERS_NAV],
  [normKey("permission")]: [PERMISSIONS.PERMISSIONS_NAV],
  [normKey("setting")]: [PERMISSIONS.SETTINGS_NAV],
  [normKey("money")]: [PERMISSIONS.ACCOUNTS_MONEY_NAV],
  [normKey("لوحة التحكم")]: [PERMISSIONS.DASHBOARD_NAV],
  [normKey("سجل الرحلات")]: [PERMISSIONS.TRIPLIST_NAV],
  [normKey("إنشاء رحلة")]: [PERMISSIONS.TRIP_ADD_NAV],
  [normKey("العملاء")]: [PERMISSIONS.CLIENTS_NAV],
  [normKey("قائمة العملاء")]: [PERMISSIONS.CLIENTS_NAV],
  [normKey("السائقين")]: [PERMISSIONS.DRIVERS_NAV],
  [normKey("سجل السائقين")]: [PERMISSIONS.DRIVERS_NAV],
  [normKey("ادارة المكافآت")]: [PERMISSIONS.REWARDS_NAV],
  [normKey("المكافآات والأكواد الترويجية")]: [PERMISSIONS.REWARDS_NAV],
  [normKey("المكافآت والأكواد الترويجية")]: [PERMISSIONS.REWARDS_NAV],
  [normKey("الدعم الفني")]: [PERMISSIONS.SUPPORT_NAV],
  [normKey("الدعم الفنى")]: [PERMISSIONS.SUPPORT_NAV],
  [normKey("إدارة الاشعارات")]: [PERMISSIONS.NOTIFICATIONS_NAV],
  [normKey("ادارة الاشعارات")]: [PERMISSIONS.NOTIFICATIONS_NAV],
  [normKey("سجل النشاطات")]: [PERMISSIONS.ACTIVITY_NAV],
  [normKey("مركز الموافقات")]: [PERMISSIONS.APPROVALS_NAV],
  [normKey("الصلاحيات")]: [PERMISSIONS.PERMISSIONS_NAV],
  [normKey("المستخدمين")]: [PERMISSIONS.USERS_NAV],
  [normKey("إدارة النظام")]: [PERMISSIONS.SYSTEM_NAV],
  [normKey("الحسابات")]: [PERMISSIONS.ACCOUNTS_MONEY_NAV],
  [normKey("الاعدادات")]: [PERMISSIONS.SETTINGS_NAV],
  [normKey("الإعدادات")]: [PERMISSIONS.SETTINGS_NAV],
  [normKey("سجل التغييرات")]: [PERMISSIONS.CHANGELOG_READ],
  [normKey("المراجعات")]: [PERMISSIONS.REVIEWS_READ],
  [normKey("المحادثات")]: [PERMISSIONS.SIDE_CHATS_READ],
  [normKey("الاعتمادات")]: [PERMISSIONS.SURANCES_READ],
  [normKey("إدارة الوسطاء")]: [PERMISSIONS.BROKERS_NAV],
  [normKey("ادارة الوسطاء")]: [PERMISSIONS.BROKERS_NAV],
  [normKey("الأكاونتات")]: [PERMISSIONS.ACCOUNTS_NAV],
  [normKey("الاكونتات")]: [PERMISSIONS.ACCOUNTS_NAV],
  [normKey("بروفايل الموظفين")]: [PERMISSIONS.EMPLOYEE_PROFILE_READ],
  [normKey("التقارير")]: [PERMISSIONS.REPORTS_NAV],
  [normKey("system leader")]: [PERMISSIONS.SYSTEM_NAV],
  [normKey("edit savings")]: [PERMISSIONS.CHANGELOG_READ],
  [normKey("reviews")]: [PERMISSIONS.REVIEWS_READ],
  [normKey("side chats")]: [PERMISSIONS.SIDE_CHATS_READ],
  [normKey("surances")]: [PERMISSIONS.SURANCES_READ],
  [normKey("between leader")]: [PERMISSIONS.BROKERS_NAV],
  [normKey("accounts")]: [PERMISSIONS.ACCOUNTS_NAV],
  [normKey("customer profile")]: [PERMISSIONS.EMPLOYEE_PROFILE_READ],
  [normKey("reports")]: [PERMISSIONS.REPORTS_NAV],
};

/** صلاحيات الإجراءات حسب module + permission_name */
const ACTION_MAP = {
  [`${normKey("السائقين")}|${normKey("delete driver")}`]: [PERMISSIONS.DRIVERS_DELETE],
  [`${normKey("السائقين")}|${normKey("drivers_read")}`]: [PERMISSIONS.DRIVERS_READ],
  [`${normKey("السائقين")}|${normKey("drivers_create")}`]: [PERMISSIONS.DRIVERS_CREATE],
  [`${normKey("السائقين")}|${normKey("drivers_edit")}`]: [PERMISSIONS.DRIVERS_EDIT],
  [`${normKey("السائقين")}|${normKey("drivers_suspend")}`]: [PERMISSIONS.DRIVERS_SUSPEND],
  [`${normKey("السائقين")}|${normKey("حذف السائق")}`]: [PERMISSIONS.DRIVERS_DELETE],
  [`${normKey("السائقين")}|${normKey("عرض السائقين")}`]: [PERMISSIONS.DRIVERS_READ],
  [`${normKey("السائقين")}|${normKey("إضافة سائق")}`]: [PERMISSIONS.DRIVERS_CREATE],
  [`${normKey("السائقين")}|${normKey("تعديل السائقين")}`]: [PERMISSIONS.DRIVERS_EDIT],
  [`${normKey("Customers")}|${normKey("customer_view")}`]: [PERMISSIONS.CLIENTS_READ],
  [`${normKey("Customers")}|${normKey("customer_create")}`]: [PERMISSIONS.CLIENTS_CREATE],
  [`${normKey("Customers")}|${normKey("customer_edit")}`]: [PERMISSIONS.CLIENTS_EDIT],
  [`${normKey("Customers")}|${normKey("customer_delete")}`]: [PERMISSIONS.CLIENTS_DELETE],
  [`${normKey("Customers")}|${normKey("customer_export")}`]: [PERMISSIONS.CLIENTS_EXPORT],
  [`${normKey("العملاء")}|${normKey("customer_view")}`]: [PERMISSIONS.CLIENTS_READ],
  [`${normKey("العملاء")}|${normKey("عرض العملاء")}`]: [PERMISSIONS.CLIENTS_READ],
  [`${normKey("العملاء")}|${normKey("إضافة عميل")}`]: [PERMISSIONS.CLIENTS_CREATE],
  [`${normKey("العملاء")}|${normKey("تعديل العملاء")}`]: [PERMISSIONS.CLIENTS_EDIT],
  [`${normKey("العملاء")}|${normKey("حذف العملاء")}`]: [PERMISSIONS.CLIENTS_DELETE],
  [`${normKey("الدعم الفني")}|${normKey("create tickets")}`]: [PERMISSIONS.SUPPORT_TICKETS_CREATE],
  [`${normKey("الدعم الفني")}|${normKey("update tickets")}`]: [PERMISSIONS.SUPPORT_TICKETS_CLOSE],
  [`${normKey("الدعم الفني")}|${normKey("delete tickets")}`]: [PERMISSIONS.SUPPORT_TICKETS_DELETE],
  [`${normKey("triplist")}|${normKey("trips with driver")}`]: [PERMISSIONS.TRIPS_DRIVER_TAB],
  [`${normKey("triplist")}|${normKey("offered trips")}`]: [PERMISSIONS.TRIPS_OFFERED_TAB],
  [`${normKey("triplist")}|${normKey("الرحلات المسندة لسائق")}`]: [PERMISSIONS.TRIPS_DRIVER_TAB],
  [`${normKey("triplist")}|${normKey("الرحلات المعروضة")}`]: [PERMISSIONS.TRIPS_OFFERED_TAB],
  [`${normKey("إنشاء رحلة")}|${normKey("add new trip")}`]: [PERMISSIONS.TRIPS_ADS_CREATE],
  [`${normKey("الرحلات المسندة لسائق")}|${normKey("add payment")}`]: [PERMISSIONS.TRIPS_ASSIGNED_PAYMENT],
  [`${normKey("الرحلات المسندة لسائق")}|${normKey("update trip")}`]: [PERMISSIONS.TRIPS_ASSIGNED_EDIT],
  [`${normKey("الرحلات المسندة لسائق")}|${normKey("trip details")}`]: [PERMISSIONS.TRIPS_ASSIGNED_DETAILS],
  [`${normKey("الرحلات المسندة لسائق")}|${normKey("إضافة دفعة")}`]: [PERMISSIONS.TRIPS_ASSIGNED_PAYMENT],
  [`${normKey("الرحلات المسندة لسائق")}|${normKey("تعديل")}`]: [PERMISSIONS.TRIPS_ASSIGNED_EDIT],
  [`${normKey("الرحلات المسندة لسائق")}|${normKey("تفاصيل")}`]: [PERMISSIONS.TRIPS_ASSIGNED_DETAILS],
  [`${normKey("الرحلات المعروضة")}|${normKey("trip attachment")}`]: [PERMISSIONS.TRIPS_LIST_OFFERED_ASSIGN],
  [`${normKey("الرحلات المعروضة")}|${normKey("chatss")}`]: [PERMISSIONS.TRIPS_LIST_OFFERED_CHAT],
  [`${normKey("الرحلات المعروضة")}|${normKey("trip edit")}`]: [PERMISSIONS.TRIPS_LIST_OFFERED_EDIT],
  [`${normKey("الرحلات المعروضة")}|${normKey("delete")}`]: [PERMISSIONS.TRIPS_LIST_OFFERED_DELETE],
  [`${normKey("العملاء")}|${normKey("add client")}`]: [PERMISSIONS.CLIENTS_CREATE],
  [`${normKey("العملاء")}|${normKey("edit client")}`]: [PERMISSIONS.CLIENTS_EDIT],
  [`${normKey("العملاء")}|${normKey("delete client")}`]: [PERMISSIONS.CLIENTS_DELETE],
  [`${normKey("العملاء")}|${normKey("view client")}`]: [PERMISSIONS.CLIENTS_READ],
  [`${normKey("المستخدمين")}|${normKey("add user")}`]: [PERMISSIONS.USERS_CREATE],
  [`${normKey("المستخدمين")}|${normKey("update user")}`]: [PERMISSIONS.USERS_EDIT],
  [`${normKey("المستخدمين")}|${normKey("delete user")}`]: [PERMISSIONS.USERS_DELETE],
  [`${normKey("السائقين")}|${normKey("driver details")}`]: [PERMISSIONS.DRIVERS_READ],
  [`${normKey("الدعم الفني")}|${normKey("support_tickets_read")}`]: [PERMISSIONS.SUPPORT_TICKETS_READ],
  [`${normKey("الدعم الفني")}|${normKey("support_tickets_reply")}`]: [PERMISSIONS.SUPPORT_TICKETS_REPLY],
  [`${normKey("الدعم الفني")}|${normKey("support_tickets_delete")}`]: [PERMISSIONS.SUPPORT_TICKETS_DELETE],
  [`${normKey("الدعم الفني")}|${normKey("support_tickets_escalate")}`]: [PERMISSIONS.SUPPORT_TICKETS_ESCALATE],
  [`${normKey("الرحلات")}|${normKey("trips_read")}`]: [PERMISSIONS.TRIPS_READ],
  [`${normKey("الرحلات")}|${normKey("trips_create")}`]: [PERMISSIONS.TRIPS_CREATE],
  [`${normKey("الرحلات")}|${normKey("trips_edit")}`]: [PERMISSIONS.TRIPS_EDIT],
  [`${normKey("الرحلات")}|${normKey("trips_cancel")}`]: [PERMISSIONS.TRIPS_CANCEL],
  [`${normKey("المستخدمين")}|${normKey("users_read")}`]: [PERMISSIONS.USERS_READ],
  [`${normKey("المستخدمين")}|${normKey("users_create")}`]: [PERMISSIONS.USERS_CREATE],
  [`${normKey("المستخدمين")}|${normKey("users_edit")}`]: [PERMISSIONS.USERS_EDIT],
  [`${normKey("المستخدمين")}|${normKey("users_delete")}`]: [PERMISSIONS.USERS_DELETE],
  [`${normKey("الصلاحيات")}|${normKey("permissions_read")}`]: [PERMISSIONS.PERMISSIONS_READ, PERMISSIONS.PERMISSIONS_DETAILS],
  [`${normKey("الصلاحيات")}|${normKey("permissions_edit")}`]: [PERMISSIONS.PERMISSIONS_EDIT, PERMISSIONS.ROLE_UPDATE],
  [`${normKey("الصلاحيات")}|${normKey("roles_read")}`]: [PERMISSIONS.ROLES_READ, PERMISSIONS.PERMISSIONS_DETAILS],
  [`${normKey("الصلاحيات")}|${normKey("roles_edit")}`]: [PERMISSIONS.ROLES_EDIT, PERMISSIONS.ROLE_UPDATE],
  [`${normKey("الصلاحيات")}|${normKey("add role")}`]: [PERMISSIONS.ROLE_ADD],
  [`${normKey("الصلاحيات")}|${normKey("update")}`]: [PERMISSIONS.ROLE_UPDATE],
  [`${normKey("الصلاحيات")}|${normKey("details")}`]: [PERMISSIONS.PERMISSIONS_DETAILS],
  [`${normKey("الصلاحيات")}|${normKey("activate")}`]: [PERMISSIONS.PERMISSIONS_ACTIVATE_ALL],
  [`${normKey("الصلاحيات")}|${normKey("delete permission")}`]: [PERMISSIONS.ROLE_DELETE],
  [`${normKey("الصلاحيات")}|${normKey("إضافة دور")}`]: [PERMISSIONS.ROLE_ADD],
  [`${normKey("الصلاحيات")}|${normKey("اضافة دور")}`]: [PERMISSIONS.ROLE_ADD],
  [`${normKey("الصلاحيات")}|${normKey("تعديل")}`]: [PERMISSIONS.ROLE_UPDATE],
  [`${normKey("الصلاحيات")}|${normKey("تفاصيل الصلاحيات")}`]: [PERMISSIONS.PERMISSIONS_DETAILS],
  [`${normKey("الصلاحيات")}|${normKey("تفعيل الكل")}`]: [PERMISSIONS.PERMISSIONS_ACTIVATE_ALL],
  [`${normKey("الصلاحيات")}|${normKey("حذف صلاحية")}`]: [PERMISSIONS.ROLE_DELETE],
  [`${normKey("الصلاحيات")}|${normKey("حذف")}`]: [PERMISSIONS.ROLE_DELETE],
  [`${normKey("مركز الموافقات")}|${normKey("approvals_read")}`]: [PERMISSIONS.APPROVALS_READ],
  [`${normKey("مركز الموافقات")}|${normKey("approvals_edit")}`]: [PERMISSIONS.APPROVALS_EDIT],
  [`${normKey("إدارة الاشعارات")}|${normKey("notifications_read")}`]: [PERMISSIONS.NOTIFICATIONS_READ],
  [`${normKey("إدارة الاشعارات")}|${normKey("notifications_send")}`]: [PERMISSIONS.NOTIFICATIONS_SEND],
  [`${normKey("إدارة الاشعارات")}|${normKey("notifications_edit")}`]: [PERMISSIONS.NOTIFICATIONS_EDIT],
  [`${normKey("إدارة الاشعارات")}|${normKey("notifications_delete")}`]: [PERMISSIONS.NOTIFICATIONS_DELETE],
  [`${normKey("المكافآت")}|${normKey("rewards_read")}`]: [PERMISSIONS.REWARDS_SETTINGS_READ],
  [`${normKey("المكافآت")}|${normKey("rewards_code_create")}`]: [PERMISSIONS.REWARDS_CODE_CREATE],
  [`${normKey("المكافآت")}|${normKey("rewards_code_edit")}`]: [PERMISSIONS.REWARDS_CODE_EDIT],
  [`${normKey("المكافآت")}|${normKey("rewards_code_delete")}`]: [PERMISSIONS.REWARDS_CODE_DELETE],
  [`${normKey("المكافآت والأكواد الترويجية")}|${normKey("code view")}`]: [PERMISSIONS.REWARDS_SETTINGS_READ],
  [`${normKey("المكافآت والاكواد الترويجية")}|${normKey("code view")}`]: [PERMISSIONS.REWARDS_SETTINGS_READ],
  [`${normKey("المكافآت والأكواد الترويجية")}|${normKey("code add")}`]: [PERMISSIONS.REWARDS_CODE_CREATE],
  [`${normKey("المكافآت والاكواد الترويجية")}|${normKey("code add")}`]: [PERMISSIONS.REWARDS_CODE_CREATE],
  [`${normKey("المكافآت والأكواد الترويجية")}|${normKey("code edit")}`]: [PERMISSIONS.REWARDS_CODE_EDIT],
  [`${normKey("المكافآت والاكواد الترويجية")}|${normKey("code edit")}`]: [PERMISSIONS.REWARDS_CODE_EDIT],
  [`${normKey("المكافآت والأكواد الترويجية")}|${normKey("code remove")}`]: [PERMISSIONS.REWARDS_CODE_DELETE],
  [`${normKey("المكافآت والاكواد الترويجية")}|${normKey("code remove")}`]: [PERMISSIONS.REWARDS_CODE_DELETE],
  [`${normKey("المكافآت والأكواد الترويجية")}|${normKey("code active")}`]: [PERMISSIONS.REWARDS_CODE_TOGGLE],
  [`${normKey("المكافآت والاكواد الترويجية")}|${normKey("code active")}`]: [PERMISSIONS.REWARDS_CODE_TOGGLE],
  [`${normKey("السائقين")}|${normKey("add driver")}`]: [PERMISSIONS.DRIVERS_CREATE],
  [`${normKey("السائقين")}|${normKey("update driver")}`]: [PERMISSIONS.DRIVERS_EDIT, PERMISSIONS.DRIVERS_SUSPEND],
  [`${normKey("الدعم الفني")}|${normKey("tickets")}`]: [PERMISSIONS.SUPPORT_TICKETS_READ],
  [`${normKey("الدعم الفني")}|${normKey("chats")}`]: [PERMISSIONS.SUPPORT_TICKETS_REPLY],
  [`${normKey("ادارة الاشعارات")}|${normKey("notification")}`]: [PERMISSIONS.NOTIFICATIONS_SEND],
  [`${normKey("إدارة النظام")}|${normKey("cities view")}`]: [PERMISSIONS.CITY_VIEW],
  [`${normKey("المدن")}|${normKey("add city")}`]: [PERMISSIONS.CITY_ADD],
  [`${normKey("المدن")}|${normKey("edit city")}`]: [PERMISSIONS.CITY_EDIT],
  [`${normKey("المدن")}|${normKey("editadd city")}`]: [PERMISSIONS.CITY_ADD, PERMISSIONS.CITY_EDIT],
  [`${normKey("المدن")}|${normKey("remove city")}`]: [PERMISSIONS.CITY_DELETE],
  [`${normKey("المدن")}|${normKey("إضافة مدينة")}`]: [PERMISSIONS.CITY_ADD],
  [`${normKey("المدن")}|${normKey("تعديل مدينة")}`]: [PERMISSIONS.CITY_EDIT],
  [`${normKey("المدن")}|${normKey("حذف مدينة")}`]: [PERMISSIONS.CITY_DELETE],
  [`${normKey("انواع المصروفات")}|${normKey("إضافة المصروفات")}`]: [PERMISSIONS.EXPENSE_TYPE_ADD],
  [`${normKey("انواع المصروفات")}|${normKey("تعديل المصروفات")}`]: [PERMISSIONS.EXPENSE_TYPE_EDIT],
  [`${normKey("انواع المصروفات")}|${normKey("حذف المصروفات")}`]: [PERMISSIONS.EXPENSE_TYPE_DELETE],
  [`${normKey("إدارة النظام")}|${normKey("انواع المصروفات")}`]: [PERMISSIONS.EXPENSE_TYPES_READ],
  [`${normKey("سجل النشاطات")}|${normKey("admin")}`]: [PERMISSIONS.ACTIVITY_ADMIN],
  [`${normKey("سجل النشاطات")}|${normKey("driver")}`]: [PERMISSIONS.ACTIVITY_DRIVER],
  [`${normKey("سجل النشاطات")}|${normKey("sales")}`]: [PERMISSIONS.ACTIVITY_SALES],
  [`${normKey("سجل النشاطات")}|${normKey("الأدمن")}`]: [PERMISSIONS.ACTIVITY_ADMIN],
  [`${normKey("سجل النشاطات")}|${normKey("السائق")}`]: [PERMISSIONS.ACTIVITY_DRIVER],
  [`${normKey("سجل النشاطات")}|${normKey("السيلز")}`]: [PERMISSIONS.ACTIVITY_SALES],
  [`${normKey("إعدادات")}|${normKey("setting")}`]: [PERMISSIONS.SETTINGS_EDIT],
  [`${normKey("setting")}|${normKey("setting")}`]: [PERMISSIONS.SETTINGS_EDIT],
  // accounts — الاكونتات / الأكاونتات (نفس التطبيع)
  [`${normKey("الأكاونتات")}|${normKey("add account")}`]: [PERMISSIONS.ACCOUNT_ADD],
  [`${normKey("الأكاونتات")}|${normKey("delete account")}`]: [PERMISSIONS.ACCOUNT_DELETE],
  [`${normKey("الأكاونتات")}|${normKey("edit account")}`]: [PERMISSIONS.ACCOUNT_EDIT],
  [`${normKey("الأكاونتات")}|${normKey("update account")}`]: [PERMISSIONS.ACCOUNT_EDIT],
  [`${normKey("الأكاونتات")}|${normKey("account details")}`]: [PERMISSIONS.ACCOUNT_DETAILS],
  [`${normKey("الأكاونتات")}|${normKey("details account")}`]: [PERMISSIONS.ACCOUNT_DETAILS],
  [`${normKey("الأكاونتات")}|${normKey("اضافة اكونت")}`]: [PERMISSIONS.ACCOUNT_ADD],
  [`${normKey("الأكاونتات")}|${normKey("إضافة أكونت")}`]: [PERMISSIONS.ACCOUNT_ADD],
  [`${normKey("الأكاونتات")}|${normKey("تعديل")}`]: [PERMISSIONS.ACCOUNT_EDIT],
  [`${normKey("الأكاونتات")}|${normKey("تفاصيل")}`]: [PERMISSIONS.ACCOUNT_DETAILS],
  [`${normKey("الأكاونتات")}|${normKey("حذف")}`]: [PERMISSIONS.ACCOUNT_DELETE],
  [`${normKey("الاكونتات")}|${normKey("add account")}`]: [PERMISSIONS.ACCOUNT_ADD],
  [`${normKey("الاكونتات")}|${normKey("delete account")}`]: [PERMISSIONS.ACCOUNT_DELETE],
  [`${normKey("الاكونتات")}|${normKey("edit account")}`]: [PERMISSIONS.ACCOUNT_EDIT],
  [`${normKey("الاكونتات")}|${normKey("update account")}`]: [PERMISSIONS.ACCOUNT_EDIT],
  [`${normKey("الاكونتات")}|${normKey("account details")}`]: [PERMISSIONS.ACCOUNT_DETAILS],
  [`${normKey("الاكونتات")}|${normKey("details account")}`]: [PERMISSIONS.ACCOUNT_DETAILS],
  [`${normKey("الاكونتات")}|${normKey("اضافة اكونت")}`]: [PERMISSIONS.ACCOUNT_ADD],
  [`${normKey("الاكونتات")}|${normKey("إضافة أكونت")}`]: [PERMISSIONS.ACCOUNT_ADD],
  [`${normKey("الاكونتات")}|${normKey("تعديل")}`]: [PERMISSIONS.ACCOUNT_EDIT],
  [`${normKey("الاكونتات")}|${normKey("تفاصيل")}`]: [PERMISSIONS.ACCOUNT_DETAILS],
  [`${normKey("الاكونتات")}|${normKey("حذف")}`]: [PERMISSIONS.ACCOUNT_DELETE],
  [`${normKey("الاعتمادات")}|${normKey("add surance")}`]: [PERMISSIONS.SURANCE_ADD],
  [`${normKey("الاعتمادات")}|${normKey("اضافة اعتماد")}`]: [PERMISSIONS.SURANCE_ADD],
  // brokers
  [`${normKey("إدارة الوسطاء")}|${normKey("delete broker")}`]: [PERMISSIONS.BROKER_DELETE],
  [`${normKey("إدارة الوسطاء")}|${normKey("add broker")}`]: [PERMISSIONS.BROKER_ADD],
  [`${normKey("إدارة الوسطاء")}|${normKey("edit broker")}`]: [PERMISSIONS.BROKER_EDIT],
  [`${normKey("إدارة الوسطاء")}|${normKey("broker details")}`]: [PERMISSIONS.BROKER_DETAILS],
  // reports
  [`${normKey("التقارير")}|${normKey("تقارير الأكاونتات")}`]: [PERMISSIONS.ACCOUNTS_REPORTS_READ],
  [`${normKey("التقارير")}|${normKey("تقارير الموظفين")}`]: [PERMISSIONS.EMPLOYEES_REPORTS_READ],
  // accounts sub-items
  [`${normKey("الحسابات")}|${normKey("حسابات السائقين")}`]: [PERMISSIONS.DRIVERS_ACCOUNTS_READ],
  [`${normKey("الحسابات")}|${normKey("الدفعات")}`]: [PERMISSIONS.PAYMENTS_READ],
  [`${normKey("الحسابات")}|${normKey("أكاونتات الموظفين")}`]: [PERMISSIONS.ACCOUNTS_EMPLOYEES_READ],
  [`${normKey("الحسابات")}|${normKey("المصروفات")}`]: [PERMISSIONS.EXPENSES_READ],
  [`${normKey("الحسابات")}|${normKey("الطلبات")}`]: [PERMISSIONS.REQUESTS_READ],
  // حسابات module (English permission_names from API)
  [`${normKey("حسابات")}|${normKey("drivers accounts")}`]: [PERMISSIONS.DRIVERS_ACCOUNTS_READ],
  [`${normKey("حسابات")}|${normKey("payments")}`]: [PERMISSIONS.PAYMENTS_READ],
  [`${normKey("حسابات")}|${normKey("acccounts")}`]: [PERMISSIONS.ACCOUNTS_EMPLOYEES_READ],
  [`${normKey("حسابات")}|${normKey("checks")}`]: [PERMISSIONS.EXPENSES_READ],
  [`${normKey("حسابات")}|${normKey("requirements")}`]: [PERMISSIONS.REQUESTS_READ],
  [`${normKey("حسابات")}|${normKey("حسابات السائقين")}`]: [PERMISSIONS.DRIVERS_ACCOUNTS_READ],
  [`${normKey("حسابات")}|${normKey("الدفعات")}`]: [PERMISSIONS.PAYMENTS_READ],
  [`${normKey("حسابات")}|${normKey("الاكونتات")}`]: [PERMISSIONS.ACCOUNTS_EMPLOYEES_READ],
  [`${normKey("حسابات")}|${normKey("المصروفات")}`]: [PERMISSIONS.EXPENSES_READ],
  [`${normKey("حسابات")}|${normKey("طلبات")}`]: [PERMISSIONS.REQUESTS_READ],
  // banks
  [`${normKey("البنوك")}|${normKey("add bank")}`]: [PERMISSIONS.BANK_ADD],
  [`${normKey("البنوك")}|${normKey("delete bank")}`]: [PERMISSIONS.BANK_DELETE],
  [`${normKey("البنوك")}|${normKey("update bank")}`]: [PERMISSIONS.BANK_EDIT],
  [`${normKey("البنوك")}|${normKey("اضافة بنك")}`]: [PERMISSIONS.BANK_ADD],
  [`${normKey("البنوك")}|${normKey("تعديل بنك")}`]: [PERMISSIONS.BANK_EDIT],
  [`${normKey("البنوك")}|${normKey("حذف بنك")}`]: [PERMISSIONS.BANK_DELETE],
  [`${normKey("إدارة النظام")}|${normKey("banks")}`]: [PERMISSIONS.BANK_VIEW],
  // nationalities
  [`${normKey("إدارة النظام")}|${normKey("nationalities")}`]: [PERMISSIONS.NATIONALITY_VIEW],
  [`${normKey("الجنسيات")}|${normKey("add nationality")}`]: [PERMISSIONS.NATIONALITY_ADD],
  [`${normKey("الجنسيات")}|${normKey("update nationality")}`]: [PERMISSIONS.NATIONALITY_EDIT],
  [`${normKey("الجنسيات")}|${normKey("delete nationality")}`]: [PERMISSIONS.NATIONALITY_DELETE],
  [`${normKey("الجنسيات")}|${normKey("إضافة جنسية")}`]: [PERMISSIONS.NATIONALITY_ADD],
  [`${normKey("الجنسيات")}|${normKey("تعديل جنسية")}`]: [PERMISSIONS.NATIONALITY_EDIT],
  [`${normKey("الجنسيات")}|${normKey("حذف جنسية")}`]: [PERMISSIONS.NATIONALITY_DELETE],
  // إنشاء رحلة new permissions
  [`${normKey("إنشاء رحلة")}|${normKey("trip assign")}`]: [PERMISSIONS.TRIPS_OFFERED_ASSIGN],
  [`${normKey("إنشاء رحلة")}|${normKey("edit trip")}`]: [PERMISSIONS.TRIPS_ADS_EDIT],
  [`${normKey("إنشاء رحلة")}|${normKey("delete trip")}`]: [PERMISSIONS.TRIPS_ADS_DELETE],
  [`${normKey("إنشاء رحلة")}|${normKey("chat trip")}`]: [PERMISSIONS.TRIPS_OFFERED_CHAT],
  [`${normKey("إنشاء رحلة")}|${normKey("available")}`]: [PERMISSIONS.TRIPS_OFFERED_AVAILABLE],
  [`${normKey("إنشاء رحلة")}|${normKey("إنشاء رحلة جديدة")}`]: [PERMISSIONS.TRIPS_ADS_CREATE],
  [`${normKey("إنشاء رحلة")}|${normKey("إسناد رحلة")}`]: [PERMISSIONS.TRIPS_OFFERED_ASSIGN],
  [`${normKey("إنشاء رحلة")}|${normKey("تعديل رحلة")}`]: [PERMISSIONS.TRIPS_ADS_EDIT],
  [`${normKey("إنشاء رحلة")}|${normKey("حذف رحلة")}`]: [PERMISSIONS.TRIPS_ADS_DELETE],
  [`${normKey("إنشاء رحلة")}|${normKey("المحادثات")}`]: [PERMISSIONS.TRIPS_OFFERED_CHAT],
  [`${normKey("إنشاء رحلة")}|${normKey("متاح")}`]: [PERMISSIONS.TRIPS_OFFERED_AVAILABLE],
  // ادارة الوسطاء (English permission_names from API)
  [`${normKey("ادارة الوسطاء")}|${normKey("add between")}`]: [PERMISSIONS.BROKER_ADD],
  [`${normKey("ادارة الوسطاء")}|${normKey("update between")}`]: [PERMISSIONS.BROKER_EDIT],
  [`${normKey("ادارة الوسطاء")}|${normKey("delete between")}`]: [PERMISSIONS.BROKER_DELETE],
  [`${normKey("ادارة الوسطاء")}|${normKey("details between")}`]: [PERMISSIONS.BROKER_DETAILS],
  [`${normKey("ادارة الوسطاء")}|${normKey("اضافة وسيط")}`]: [PERMISSIONS.BROKER_ADD],
  [`${normKey("ادارة الوسطاء")}|${normKey("تعديل وسيط")}`]: [PERMISSIONS.BROKER_EDIT],
  [`${normKey("ادارة الوسطاء")}|${normKey("حذف وسيط")}`]: [PERMISSIONS.BROKER_DELETE],
  // تقارير (English permission_names from API)
  [`${normKey("تقارير")}|${normKey("accounts reports")}`]: [PERMISSIONS.ACCOUNTS_REPORTS_READ],
  [`${normKey("تقارير")}|${normKey("customers reports")}`]: [PERMISSIONS.EMPLOYEES_REPORTS_READ],
  [`${normKey("تقارير")}|${normKey("تقارير الاكونتات")}`]: [PERMISSIONS.ACCOUNTS_REPORTS_READ],
  [`${normKey("تقارير")}|${normKey("تقارير الموظفين")}`]: [PERMISSIONS.EMPLOYEES_REPORTS_READ],
};

const MODULE_ICONS = {
  sidebar: { icon: "📂", iconBg: "bg-amber-100" },
  السائقين: { icon: "🚗", iconBg: "bg-green-100" },
  drivers: { icon: "🚗", iconBg: "bg-green-100" },
  Customers: { icon: "👥", iconBg: "bg-blue-100" },
  العملاء: { icon: "👥", iconBg: "bg-blue-100" },
  الرحلات: { icon: "📋", iconBg: "bg-teal-100" },
  trips: { icon: "📋", iconBg: "bg-teal-100" },
  المستخدمين: { icon: "👤", iconBg: "bg-gray-100" },
  الصلاحيات: { icon: "🔐", iconBg: "bg-amber-100" },
  "الدعم الفني": { icon: "🎧", iconBg: "bg-purple-100" },
  "إدارة الاشعارات": { icon: "🔔", iconBg: "bg-yellow-100" },
  المكافآت: { icon: "🎁", iconBg: "bg-pink-100" },
  "مركز الموافقات": { icon: "✅", iconBg: "bg-emerald-100" },
  // الجديدة
  "الرحلات المسندة لسائق": { icon: "🚕", iconBg: "bg-green-100" },
  "الرحلات المعروضة": { icon: "📢", iconBg: "bg-orange-100" },
  "إنشاء رحلة": { icon: "➕", iconBg: "bg-blue-100" },
  "ادارة الاشعارات": { icon: "🔔", iconBg: "bg-yellow-100" },
  "سجل النشاطات": { icon: "📝", iconBg: "bg-slate-100" },
  "إدارة النظام": { icon: "🖥️", iconBg: "bg-zinc-100" },
  الجنسيات: { icon: "🌍", iconBg: "bg-teal-100" },
  المدن: { icon: "🏙️", iconBg: "bg-sky-100" },
  "انواع المصروفات": { icon: "💸", iconBg: "bg-red-100" },
  "المكافآت والأكواد الترويجية": { icon: "🎁", iconBg: "bg-pink-100" },
  "المكافآات والأكواد الترويجية": { icon: "🎁", iconBg: "bg-pink-100" },
  triplist: { icon: "📋", iconBg: "bg-teal-100" },
  // الجديدة من الـ API
  المراجعات: { icon: "⭐", iconBg: "bg-yellow-100" },
  المحادثات: { icon: "💬", iconBg: "bg-blue-100" },
  "side chats": { icon: "💬", iconBg: "bg-blue-100" },
  الاعتمادات: { icon: "🛡️", iconBg: "bg-cyan-100" },
  "إدارة الوسطاء": { icon: "🤝", iconBg: "bg-indigo-100" },
  "ادارة الوسطاء": { icon: "🤝", iconBg: "bg-indigo-100" },
  الأكاونتات: { icon: "🏦", iconBg: "bg-emerald-100" },
  الاكونتات: { icon: "🏦", iconBg: "bg-emerald-100" },
  الحسابات: { icon: "💰", iconBg: "bg-green-100" },
  حسابات: { icon: "💰", iconBg: "bg-green-100" },
  التقارير: { icon: "📈", iconBg: "bg-violet-100" },
  تقارير: { icon: "📈", iconBg: "bg-violet-100" },
  "بروفايل الموظفين": { icon: "👨‍💼", iconBg: "bg-rose-100" },
  "سجل التغييرات": { icon: "🕐", iconBg: "bg-slate-100" },
  البنوك: { icon: "🏛️", iconBg: "bg-amber-100" },
  banks: { icon: "🏛️", iconBg: "bg-amber-100" },
};

function lookupInternalKeys(permission) {
  const name = permission?.permission_name ?? "";
  const module = permission?.module ?? "";
  const nName = normKey(name);
  const nModule = normKey(module);

  if (nModule === normKey("sidebar") || module === "sidebar") {
    return SIDEBAR_MAP[nName] ?? [];
  }

  const actionKey = `${nModule}|${nName}`;
  if (ACTION_MAP[actionKey]) return ACTION_MAP[actionKey];

  if (Object.values(PERMISSIONS).includes(name)) return [name];

  return [];
}

/** كatalog ثابت لمعرّفات API → مفاتيح داخلية (fallback عند perm:id فقط) */
const PERM_ID_CATALOG = [
  { id: 47, module: "sidebar", permission_name: "trip add" },
  { id: 20, module: "sidebar", permission_name: "ادارة الاشعارات" },
  { id: 56, module: "sidebar", permission_name: "setting" },
  { id: 60, module: "sidebar", permission_name: "money" },
  { id: 26, module: "sidebar", permission_name: "الدعم الفني" },
  { id: 50, module: "sidebar", permission_name: "drivers" },
  { id: 58, module: "sidebar", permission_name: "permission" },
  { id: 51, module: "sidebar", permission_name: "clients" },
  { id: 57, module: "sidebar", permission_name: "users" },
  { id: 9, module: "sidebar", permission_name: "المكافآات والأكواد الترويجية" },
  { id: 46, module: "sidebar", permission_name: "triplist" },
  { id: 25, module: "sidebar", permission_name: "سجل النشاطات" },
  { id: 59, module: "sidebar", permission_name: "dashboard" },
  { id: 21, module: "sidebar", permission_name: "مركز الموافقات" },
  { id: 38, module: "triplist", permission_name: "trips with driver" },
  { id: 36, module: "triplist", permission_name: "offered trips" },
  { id: 14, module: "إدارة النظام", permission_name: "cities view" },
  { id: 15, module: "إدارة النظام", permission_name: "انواع المصروفات" },
  { id: 48, module: "إنشاء رحلة", permission_name: "add new trip" },
  { id: 19, module: "ادارة الاشعارات", permission_name: "notification" },
  { id: 27, module: "الدعم الفني", permission_name: "tickets" },
  { id: 31, module: "الدعم الفني", permission_name: "chats" },
  { id: 30, module: "الدعم الفني", permission_name: "create tickets" },
  { id: 29, module: "الدعم الفني", permission_name: "update tickets" },
  { id: 28, module: "الدعم الفني", permission_name: "delete tickets" },
  { id: 39, module: "الرحلات المسندة لسائق", permission_name: "add payment" },
  { id: 40, module: "الرحلات المسندة لسائق", permission_name: "update trip" },
  { id: 41, module: "الرحلات المسندة لسائق", permission_name: "trip details" },
  { id: 42, module: "الرحلات المعروضة", permission_name: "trip attachment" },
  { id: 44, module: "الرحلات المعروضة", permission_name: "chatss" },
  { id: 43, module: "الرحلات المعروضة", permission_name: "trip edit" },
  { id: 45, module: "الرحلات المعروضة", permission_name: "delete" },
  { id: 32, module: "السائقين", permission_name: "add driver" },
  { id: 34, module: "السائقين", permission_name: "update driver" },
  { id: 49, module: "السائقين", permission_name: "driver details" },
  { id: 33, module: "السائقين", permission_name: "delete driver" },
  { id: 52, module: "العملاء", permission_name: "add client" },
  { id: 54, module: "العملاء", permission_name: "edit client" },
  { id: 55, module: "العملاء", permission_name: "delete client" },
  { id: 53, module: "العملاء", permission_name: "view client" },
  { id: 10, module: "المدن", permission_name: "add city" },
  { id: 11, module: "المدن", permission_name: "editadd city" },
  { id: 12, module: "المدن", permission_name: "edit city" },
  { id: 13, module: "المدن", permission_name: "remove city" },
  { id: 61, module: "المستخدمين", permission_name: "add user" },
  { id: 62, module: "المستخدمين", permission_name: "update user" },
  { id: 63, module: "المستخدمين", permission_name: "delete user" },
  { id: 7, module: "المكافآت والأكواد الترويجية", permission_name: "code add" },
  { id: 5, module: "المكافآت والأكواد الترويجية", permission_name: "code edit" },
  { id: 8, module: "المكافآت والأكواد الترويجية", permission_name: "code active" },
  { id: 6, module: "المكافآت والأكواد الترويجية", permission_name: "code remove" },
  { id: 4, module: "المكافآت والأكواد الترويجية", permission_name: "code view" },
  { id: 18, module: "انواع المصروفات", permission_name: "إضافة المصروفات" },
  { id: 16, module: "انواع المصروفات", permission_name: "تعديل المصروفات" },
  { id: 17, module: "انواع المصروفات", permission_name: "حذف المصروفات" },
  { id: 22, module: "سجل النشاطات", permission_name: "admin" },
  { id: 24, module: "سجل النشاطات", permission_name: "driver" },
  { id: 23, module: "سجل النشاطات", permission_name: "sales" },
  // sidebar entries for new permissions (permission_name as returned by API)
  { id: 64, module: "sidebar", permission_name: "edit savings" },
  { id: 65, module: "sidebar", permission_name: "reviews" },
  { id: 66, module: "sidebar", permission_name: "side chats" },
  { id: 67, module: "sidebar", permission_name: "surances" },
  { id: 68, module: "sidebar", permission_name: "between leader" },
  { id: 69, module: "sidebar", permission_name: "accounts" },
  { id: 70, module: "sidebar", permission_name: "customer profile" },
  { id: 71, module: "sidebar", permission_name: "reports" },
  { id: 106, module: "sidebar", permission_name: "system leader" },
  // system management tabs
  { id: 105, module: "إدارة النظام", permission_name: "banks" },
  { id: 143, module: "إدارة النظام", permission_name: "nationalities" },
  { id: 146, module: "الجنسيات", permission_name: "add nationality" },
  { id: 145, module: "الجنسيات", permission_name: "update nationality" },
  { id: 144, module: "الجنسيات", permission_name: "delete nationality" },
  { id: 73, module: "البنوك", permission_name: "add bank" },
  { id: 74, module: "البنوك", permission_name: "delete bank" },
  { id: 75, module: "البنوك", permission_name: "update bank" },
  { id: 77, module: "تقارير", permission_name: "accounts reports" },
  { id: 78, module: "تقارير", permission_name: "customers reports" },
  { id: 79, module: "الاكونتات", permission_name: "add account" },
  { id: 80, module: "الاكونتات", permission_name: "delete account" },
  { id: 81, module: "الاكونتات", permission_name: "update account" },
  { id: 82, module: "الاكونتات", permission_name: "details account" },
  { id: 147, module: "الصلاحيات", permission_name: "add role" },
  { id: 148, module: "الصلاحيات", permission_name: "details" },
  { id: 149, module: "الصلاحيات", permission_name: "activate" },
  { id: 150, module: "الصلاحيات", permission_name: "update" },
  { id: 151, module: "الصلاحيات", permission_name: "delete permission" },
  { id: 83, module: "الاعتمادات", permission_name: "add surance" },
  { id: 84, module: "المكافآات والأكواد الترويجية", permission_name: "app download" },
  { id: 85, module: "المكافآات والأكواد الترويجية", permission_name: "invite" },
  { id: 86, module: "المكافآات والأكواد الترويجية", permission_name: "points system" },
  { id: 87, module: "المكافآات والأكواد الترويجية", permission_name: "code add" },
  { id: 88, module: "المكافآات والأكواد الترويجية", permission_name: "code view" },
  { id: 89, module: "المكافآات والأكواد الترويجية", permission_name: "code remove" },
  { id: 90, module: "المكافآات والأواد الترويجية", permission_name: "code edit" },
  { id: 91, module: "ادارة الوسطاء", permission_name: "delete between" },
  { id: 92, module: "ادارة الوسطاء", permission_name: "add between" },
  { id: 93, module: "ادارة الوسطاء", permission_name: "update between" },
  { id: 94, module: "ادارة الوسطاء", permission_name: "details between" },
  { id: 95, module: "إنشاء رحلة", permission_name: "trip assign" },
  { id: 96, module: "إنشاء رحلة", permission_name: "edit trip" },
  { id: 97, module: "إنشاء رحلة", permission_name: "delete trip" },
  { id: 98, module: "إنشاء رحلة", permission_name: "chat trip" },
  { id: 99, module: "إنشاء رحلة", permission_name: "available" },
  { id: 100, module: "حسابات", permission_name: "drivers accounts" },
  { id: 101, module: "حسابات", permission_name: "payments" },
  { id: 102, module: "حسابات", permission_name: "acccounts" },
  { id: 103, module: "حسابات", permission_name: "checks" },
  { id: 104, module: "حسابات", permission_name: "requirements" },
  { id: 106, module: "sidebar", permission_name: "system leader" },
];

const PERM_ID_TO_KEYS = Object.fromEntries(
  PERM_ID_CATALOG.map((p) => [String(p.id), lookupInternalKeys(p)])
);

/** يوسّع perm:47 إلى مفاتيح Trips.Create وغيرها */
export function expandPermIdKeys(permToken) {
  if (!permToken?.startsWith?.("perm:")) return [];
  const id = permToken.slice(5);
  return PERM_ID_TO_KEYS[id] ?? [];
}

/** تحويل صلاحيات الـ API إلى مفاتيح داخلية للتحقق */
export function apiPermissionsToInternalKeys(apiPermissions = []) {
  const keys = new Set();
  for (const p of apiPermissions) {
    const mapped = lookupInternalKeys(p);
    if (mapped.length) {
      mapped.forEach((k) => keys.add(k));
    }
    if (p?.id != null) keys.add(`perm:${p.id}`);
  }
  return [...keys];
}

/** تجميع صلاحيات الـ API حسب الوحدة لعرضها في الواجهة */
export function groupPermissionsByModule(permissions = []) {
  const groups = new Map();

  for (const p of permissions) {
    const moduleName = p.module || "عام";
    if (!groups.has(moduleName)) {
      const style = MODULE_ICONS[moduleName] ?? MODULE_ICONS[normKey(moduleName)] ?? {
        icon: "📌",
        iconBg: "bg-gray-100",
      };
      groups.set(moduleName, {
        id: normKey(moduleName) || "general",
        name: moduleName,
        icon: style.icon,
        iconBg: style.iconBg,
        permissions: [],
      });
    }
    groups.get(moduleName).permissions.push({
      id: p.id,
      key: String(p.id),
      label: p.display_name || p.permission_name,
      permission_name: p.permission_name,
      module: p.module,
      raw: p,
    });
  }

  return [...groups.values()].sort((a, b) => {
    if (a.name === "sidebar") return -1;
    if (b.name === "sidebar") return 1;
    return a.name.localeCompare(b.name, "ar");
  });
}

export function moduleStateFromPermissionIds(modules, assignedIds = new Set()) {
  const state = {};
  for (const mod of modules) {
    state[mod.id] = mod.permissions.map((p) => assignedIds.has(String(p.id)));
  }
  return state;
}

export function permissionIdsFromModuleState(modules, moduleState) {
  const ids = [];
  for (const mod of modules) {
    mod.permissions.forEach((p, i) => {
      if (moduleState[mod.id]?.[i]) ids.push(p.id);
    });
  }
  return ids;
}

export function selectAllModuleState(modules, enabled = true) {
  const state = {};
  for (const mod of modules) {
    state[mod.id] = mod.permissions.map(() => enabled);
  }
  return state;
}
