/**
 * Enterprise permission keys for Drivo Admin Dashboard.
 * Assigned via API /api/role-permissions and roles.
 */

export const PERMISSIONS = {
  TRIPS_READ: "Trips.Read",
  TRIPS_EDIT: "Trips.Edit",
  TRIPS_DELETE: "Trips.Delete",
  TRIPS_CREATE: "Trips.Create",
  DRIVERS_READ: "Drivers.Read",
  DRIVERS_CREATE: "Drivers.Create",
  DRIVERS_EDIT: "Drivers.Edit",
  DRIVERS_DELETE: "Drivers.Delete",
  BROKERS_READ: "Brokers.Read",
  BROKERS_CREATE: "Brokers.Create",
  BROKERS_EDIT: "Brokers.Edit",
  BROKERS_DELETE: "Brokers.Delete",
  CLIENTS_READ: "Clients.Read",
  CLIENTS_CREATE: "Clients.Create",
  CLIENTS_EDIT: "Clients.Edit",
  CLIENTS_DELETE: "Clients.Delete",
  USERS_READ: "Users.Read",
  USERS_CREATE: "Users.Create",
  USERS_EDIT: "Users.Edit",
  USERS_DELETE: "Users.Delete",
  ROLES_READ: "Roles.Read",
  ROLES_EDIT: "Roles.Edit",
  /** إضافة دور — API perm:147 */
  ROLE_ADD: "perm:147",
  /** تعديل دور — API perm:150 */
  ROLE_UPDATE: "perm:150",
  /** تفاصيل/إدارة صلاحيات الدور — API perm:148 */
  PERMISSIONS_DETAILS: "perm:148",
  /** تفعيل كل الصلاحيات لدور — API perm:149 */
  PERMISSIONS_ACTIVATE_ALL: "perm:149",
  /** حذف دور/صلاحية — API perm:151 */
  ROLE_DELETE: "perm:151",
  PERMISSIONS_READ: "Permissions.Read",
  PERMISSIONS_EDIT: "Permissions.Edit",
  NOTIFICATIONS_READ: "Notifications.Read",
  NOTIFICATIONS_SEND: "Notifications.Send",
  SUPPORT_READ: "Support.Read",
  SUPPORT_EDIT: "Support.Edit",
  REWARDS_READ: "Rewards.Read",
  REWARDS_EDIT: "Rewards.Edit",
  REWARDS_SETTINGS_READ: "Rewards.Settings.Read",
  REWARDS_CODE_CREATE: "Rewards.Code.Create",
  REWARDS_CODE_EDIT: "Rewards.Code.Edit",
  REWARDS_CODE_DELETE: "Rewards.Code.Delete",
  REWARDS_CODE_TOGGLE: "Rewards.Code.Toggle",
  CLIENTS_EXPORT: "Clients.Export",
  DRIVERS_SUSPEND: "Drivers.Suspend",
  TRIPS_EXPORT: "Trips.Export",
  TRIPS_CANCEL: "Trips.Cancel",
  TRIPS_PAYMENT_ADD: "Trips.Payment.Add",
  TRIPS_STATUS_CHANGE: "Trips.Status.Change",
  TRIPS_VIEW_DETAILS: "Trips.ViewDetails",
  TRIPS_DRIVER_TAB: "Trips.DriverTab",
  TRIPS_OFFERED_TAB: "Trips.OfferedTab",
  /** إجراءات الرحلات المعروضة من triplist (معرّفات 42–45) */
  TRIPS_LIST_OFFERED_ASSIGN: "perm:42",
  TRIPS_LIST_OFFERED_EDIT: "perm:43",
  TRIPS_LIST_OFFERED_CHAT: "perm:44",
  TRIPS_LIST_OFFERED_DELETE: "perm:45",
  /** إجراءات الرحلات المسندة لسائق (معرّفات 39–41) */
  TRIPS_ASSIGNED_PAYMENT: "perm:39",
  TRIPS_ASSIGNED_EDIT: "perm:40",
  TRIPS_ASSIGNED_DETAILS: "perm:41",
  /** إجراءات صفحة إنشاء رحلة / قائمة المعروضة (معرّفات 95–99) */
  TRIPS_OFFERED_ASSIGN: "perm:95",
  TRIPS_OFFERED_CHAT: "perm:98",
  TRIPS_OFFERED_AVAILABLE: "perm:99",
  TRIPS_ADS_READ: "Trips.Ads.Read",
  TRIPS_ADS_CREATE: "perm:48",
  TRIPS_ADS_EDIT: "perm:96",
  TRIPS_ADS_DELETE: "perm:97",
  TRIPS_ADS_PUBLISH: "Trips.Ads.Publish",
  SUPPORT_TICKETS_READ: "Support.Tickets.Read",
  SUPPORT_TICKETS_CREATE: "Support.Tickets.Create",
  SUPPORT_TICKETS_REPLY: "Support.Tickets.Reply",
  SUPPORT_TICKETS_CLOSE: "Support.Tickets.Close",
  SUPPORT_TICKETS_DELETE: "Support.Tickets.Delete",
  SUPPORT_TICKETS_ESCALATE: "Support.Tickets.Escalate",
  NOTIFICATIONS_EDIT: "Notifications.Edit",
  NOTIFICATIONS_DELETE: "Notifications.Delete",
  NOTIFICATIONS_SCHEDULE: "Notifications.Schedule",
  ACTIVITY_READ: "Activity.Read",
  ACTIVITY_ADMIN: "Activity.Admin",
  ACTIVITY_SALES: "Activity.Sales",
  ACTIVITY_DRIVER: "Activity.Driver",
  SETTINGS_READ: "Settings.Read",
  SETTINGS_EDIT: "Settings.Edit",
  SYSTEM_READ: "System.Read",
  SYSTEM_EDIT: "System.Edit",
  EXPENSE_TYPES_READ: "perm:15",
  EXPENSE_TYPE_EDIT: "perm:16",
  EXPENSE_TYPE_DELETE: "perm:17",
  EXPENSE_TYPE_ADD: "perm:18",
  CITY_VIEW: "perm:14",
  CITY_ADD: "perm:10",
  CITY_EDIT: "perm:12",
  CITY_DELETE: "perm:13",
  BANK_VIEW: "perm:105",
  BANK_ADD: "perm:73",
  BANK_DELETE: "perm:74",
  BANK_EDIT: "perm:75",
  NATIONALITY_VIEW: "perm:143",
  NATIONALITY_ADD: "perm:146",
  NATIONALITY_EDIT: "perm:145",
  NATIONALITY_DELETE: "perm:144",
  APPROVALS_READ: "Approvals.Read",
  APPROVALS_EDIT: "Approvals.Edit",
  DASHBOARD_READ: "Dashboard.Read",
  ACCOUNTS_READ: "Accounts.Read",
  /** صلاحيات ظهور عناصر الـ sidebar — مرتبطة بمعرّف API مباشرة */
  DASHBOARD_NAV: "perm:59",
  TRIPLIST_NAV: "perm:46",
  TRIP_ADD_NAV: "perm:47",
  DRIVERS_NAV: "perm:50",
  CLIENTS_NAV: "perm:51",
  REWARDS_NAV: "perm:9",
  SUPPORT_NAV: "perm:26",
  NOTIFICATIONS_NAV: "perm:20",
  ACTIVITY_NAV: "perm:25",
  APPROVALS_NAV: "perm:21",
  SETTINGS_NAV: "perm:56",
  USERS_NAV: "perm:57",
  PERMISSIONS_NAV: "perm:58",
  ACCOUNTS_MONEY_NAV: "perm:60",
  CHANGELOG_READ: "perm:64",
  REVIEWS_READ: "perm:65",
  SIDE_CHATS_READ: "perm:66",
  SURANCES_READ: "perm:67",
  BROKERS_NAV: "perm:68",
  ACCOUNTS_NAV: "perm:69",
  EMPLOYEE_PROFILE_READ: "perm:70",
  REPORTS_NAV: "perm:71",
  SYSTEM_NAV: "perm:106",
  DRIVERS_ACCOUNTS_READ: "perm:100",
  PAYMENTS_READ: "perm:101",
  ACCOUNTS_EMPLOYEES_READ: "perm:102",
  EXPENSES_READ: "perm:103",
  REQUESTS_READ: "perm:104",
  ACCOUNTS_REPORTS_READ: "perm:77",
  EMPLOYEES_REPORTS_READ: "perm:78",
  ACCOUNT_ADD: "perm:79",
  ACCOUNT_DELETE: "perm:80",
  ACCOUNT_EDIT: "perm:81",
  ACCOUNT_DETAILS: "perm:82",
  SURANCE_ADD: "perm:83",
  BROKER_DELETE: "perm:91",
  BROKER_ADD: "perm:92",
  BROKER_EDIT: "perm:93",
  BROKER_DETAILS: "perm:94",
};

export const ALL_PERMISSIONS = Object.values(PERMISSIONS);

export const PERMISSION_LABELS = {
  [PERMISSIONS.TRIPS_READ]: "عرض الرحلات",
  [PERMISSIONS.TRIPS_EDIT]: "تعديل الرحلات",
  [PERMISSIONS.TRIPS_DELETE]: "حذف الرحلات",
  [PERMISSIONS.TRIPS_CREATE]: "إنشاء الرحلات",
  [PERMISSIONS.DRIVERS_READ]: "عرض السائقين",
  [PERMISSIONS.DRIVERS_CREATE]: "إضافة سائق",
  [PERMISSIONS.DRIVERS_EDIT]: "تعديل السائقين",
  [PERMISSIONS.DRIVERS_DELETE]: "حذف السائقين",
  [PERMISSIONS.BROKERS_READ]: "عرض الوسطاء",
  [PERMISSIONS.BROKERS_CREATE]: "إضافة وسيط",
  [PERMISSIONS.BROKERS_EDIT]: "تعديل الوسطاء",
  [PERMISSIONS.BROKERS_DELETE]: "حذف الوسطاء",
  [PERMISSIONS.CLIENTS_READ]: "عرض العملاء",
  [PERMISSIONS.CLIENTS_CREATE]: "إضافة عميل",
  [PERMISSIONS.CLIENTS_EDIT]: "تعديل العملاء",
  [PERMISSIONS.CLIENTS_DELETE]: "حذف العملاء",
  [PERMISSIONS.USERS_READ]: "عرض المستخدمين",
  [PERMISSIONS.USERS_CREATE]: "إنشاء مستخدم",
  [PERMISSIONS.USERS_EDIT]: "تعديل المستخدمين",
  [PERMISSIONS.USERS_DELETE]: "حذف المستخدمين",
  [PERMISSIONS.ROLES_READ]: "عرض الأدوار",
  [PERMISSIONS.ROLES_EDIT]: "تعديل الأدوار",
  [PERMISSIONS.ROLE_ADD]: "إضافة دور",
  [PERMISSIONS.ROLE_UPDATE]: "تعديل",
  [PERMISSIONS.PERMISSIONS_DETAILS]: "تفاصيل الصلاحيات",
  [PERMISSIONS.PERMISSIONS_ACTIVATE_ALL]: "تفعيل الكل",
  [PERMISSIONS.ROLE_DELETE]: "حذف صلاحية",
  [PERMISSIONS.PERMISSIONS_READ]: "عرض الصلاحيات",
  [PERMISSIONS.PERMISSIONS_EDIT]: "تعديل الصلاحيات",
  [PERMISSIONS.NOTIFICATIONS_READ]: "عرض الإشعارات",
  [PERMISSIONS.NOTIFICATIONS_SEND]: "إرسال إشعارات",
  [PERMISSIONS.SUPPORT_READ]: "عرض الدعم",
  [PERMISSIONS.SUPPORT_EDIT]: "إدارة الدعم",
  [PERMISSIONS.REWARDS_READ]: "عرض المكافآت",
  [PERMISSIONS.REWARDS_EDIT]: "تعديل المكافآت",
  [PERMISSIONS.REWARDS_SETTINGS_READ]: "عرض الإعدادات",
  [PERMISSIONS.REWARDS_CODE_CREATE]: "إضافة كود ترويجي",
  [PERMISSIONS.REWARDS_CODE_EDIT]: "تعديل الكود",
  [PERMISSIONS.REWARDS_CODE_DELETE]: "حذف الكود",
  [PERMISSIONS.REWARDS_CODE_TOGGLE]: "تفعيل/إيقاف الكود",
  [PERMISSIONS.CLIENTS_EXPORT]: "تصدير البيانات",
  [PERMISSIONS.DRIVERS_SUSPEND]: "تعليق السائق",
  [PERMISSIONS.TRIPS_EXPORT]: "تصدير التقارير",
  [PERMISSIONS.TRIPS_CANCEL]: "إلغاء رحلة",
  [PERMISSIONS.TRIPS_PAYMENT_ADD]: "إضافة دفعة",
  [PERMISSIONS.TRIPS_STATUS_CHANGE]: "تغيير حالة الرحلة",
  [PERMISSIONS.TRIPS_VIEW_DETAILS]: "عرض تفاصيل الرحلة",
  [PERMISSIONS.TRIPS_DRIVER_TAB]: "رحلات مسندة لسائق",
  [PERMISSIONS.TRIPS_OFFERED_TAB]: "الرحلات المعروضة",
  [PERMISSIONS.TRIPS_LIST_OFFERED_ASSIGN]: "إسناد (سجل الرحلات)",
  [PERMISSIONS.TRIPS_LIST_OFFERED_EDIT]: "تعديل (سجل الرحلات)",
  [PERMISSIONS.TRIPS_LIST_OFFERED_CHAT]: "محادثات (سجل الرحلات)",
  [PERMISSIONS.TRIPS_LIST_OFFERED_DELETE]: "حذف (سجل الرحلات)",
  [PERMISSIONS.TRIPS_ASSIGNED_PAYMENT]: "إضافة دفعة",
  [PERMISSIONS.TRIPS_ASSIGNED_EDIT]: "تعديل",
  [PERMISSIONS.TRIPS_ASSIGNED_DETAILS]: "تفاصيل",
  [PERMISSIONS.TRIPS_OFFERED_ASSIGN]: "إسناد رحلة",
  [PERMISSIONS.TRIPS_OFFERED_CHAT]: "محادثات الرحلة",
  [PERMISSIONS.TRIPS_OFFERED_AVAILABLE]: "متاح",
  [PERMISSIONS.TRIPS_ADS_READ]: "عرض الإعلانات",
  [PERMISSIONS.TRIPS_ADS_CREATE]: "إضافة إعلان",
  [PERMISSIONS.TRIPS_ADS_EDIT]: "تعديل إعلان",
  [PERMISSIONS.TRIPS_ADS_DELETE]: "حذف إعلان",
  [PERMISSIONS.TRIPS_ADS_PUBLISH]: "نشر الإعلان",
  [PERMISSIONS.SUPPORT_TICKETS_READ]: "عرض التذاكر",
  [PERMISSIONS.SUPPORT_TICKETS_CREATE]: "إنشاء تذكرة",
  [PERMISSIONS.SUPPORT_TICKETS_REPLY]: "الرد على التذاكر",
  [PERMISSIONS.SUPPORT_TICKETS_CLOSE]: "إغلاق التذكرة",
  [PERMISSIONS.SUPPORT_TICKETS_DELETE]: "حذف التذكرة",
  [PERMISSIONS.SUPPORT_TICKETS_ESCALATE]: "تصعيد التذكرة",
  [PERMISSIONS.NOTIFICATIONS_EDIT]: "تعديل إشعار",
  [PERMISSIONS.NOTIFICATIONS_DELETE]: "حذف إشعار",
  [PERMISSIONS.NOTIFICATIONS_SCHEDULE]: "جدولة إشعار",
  [PERMISSIONS.ACTIVITY_READ]: "عرض سجل النشاط",
  [PERMISSIONS.ACTIVITY_ADMIN]: "سجل نشاط الأدمن",
  [PERMISSIONS.ACTIVITY_SALES]: "سجل نشاط السيلز",
  [PERMISSIONS.ACTIVITY_DRIVER]: "سجل نشاط السائق",
  [PERMISSIONS.SETTINGS_READ]: "عرض الإعدادات",
  [PERMISSIONS.SETTINGS_EDIT]: "تعديل الإعدادات",
  [PERMISSIONS.SYSTEM_READ]: "عرض إعدادات النظام",
  [PERMISSIONS.SYSTEM_EDIT]: "تعديل النظام",
  [PERMISSIONS.EXPENSE_TYPES_READ]: "انواع المصروفات",
  [PERMISSIONS.EXPENSE_TYPE_ADD]: "إضافة المصروفات",
  [PERMISSIONS.EXPENSE_TYPE_EDIT]: "تعديل المصروفات",
  [PERMISSIONS.EXPENSE_TYPE_DELETE]: "حذف المصروفات",
  [PERMISSIONS.CITY_VIEW]: "المدن",
  [PERMISSIONS.CITY_ADD]: "إضافة مدينة",
  [PERMISSIONS.CITY_EDIT]: "تعديل مدينة",
  [PERMISSIONS.CITY_DELETE]: "حذف مدينة",
  [PERMISSIONS.BANK_VIEW]: "البنوك",
  [PERMISSIONS.BANK_ADD]: "اضافة بنك",
  [PERMISSIONS.BANK_EDIT]: "تعديل بنك",
  [PERMISSIONS.BANK_DELETE]: "حذف بنك",
  [PERMISSIONS.NATIONALITY_VIEW]: "الجنسيات",
  [PERMISSIONS.NATIONALITY_ADD]: "إضافة جنسية",
  [PERMISSIONS.NATIONALITY_EDIT]: "تعديل جنسية",
  [PERMISSIONS.NATIONALITY_DELETE]: "حذف جنسية",
  [PERMISSIONS.APPROVALS_READ]: "عرض الموافقات",
  [PERMISSIONS.APPROVALS_EDIT]: "إدارة الموافقات",
  [PERMISSIONS.DASHBOARD_READ]: "عرض لوحة التحكم",
  [PERMISSIONS.ACCOUNTS_READ]: "عرض الحسابات",
  [PERMISSIONS.DASHBOARD_NAV]: "لوحة التحكم",
  [PERMISSIONS.TRIPLIST_NAV]: "سجل الرحلات",
  [PERMISSIONS.TRIP_ADD_NAV]: "إنشاء رحلة",
  [PERMISSIONS.DRIVERS_NAV]: "السائقين",
  [PERMISSIONS.CLIENTS_NAV]: "العملاء",
  [PERMISSIONS.REWARDS_NAV]: "ادارة المكافآت",
  [PERMISSIONS.SUPPORT_NAV]: "الدعم الفني",
  [PERMISSIONS.NOTIFICATIONS_NAV]: "إدارة الاشعارات",
  [PERMISSIONS.ACTIVITY_NAV]: "سجل النشاطات",
  [PERMISSIONS.APPROVALS_NAV]: "مركز الموافقات",
  [PERMISSIONS.SETTINGS_NAV]: "الاعدادات",
  [PERMISSIONS.USERS_NAV]: "المستخدمين",
  [PERMISSIONS.PERMISSIONS_NAV]: "الصلاحيات",
  [PERMISSIONS.ACCOUNTS_MONEY_NAV]: "الحسابات",
  [PERMISSIONS.REVIEWS_READ]: "المراجعات",
  [PERMISSIONS.SIDE_CHATS_READ]: "المحادثات",
  [PERMISSIONS.SURANCES_READ]: "الاعتمادات",
  [PERMISSIONS.BROKERS_NAV]: "إدارة الوسطاء",
  [PERMISSIONS.ACCOUNTS_NAV]: "الأكاونتات",
  [PERMISSIONS.EMPLOYEE_PROFILE_READ]: "بروفايل الموظفين",
  [PERMISSIONS.REPORTS_NAV]: "التقارير",
  [PERMISSIONS.SYSTEM_NAV]: "إدارة النظام",
  [PERMISSIONS.CHANGELOG_READ]: "سجل التغييرات",
  [PERMISSIONS.DRIVERS_ACCOUNTS_READ]: "حسابات السائقين",
  [PERMISSIONS.PAYMENTS_READ]: "الدفعات",
  [PERMISSIONS.ACCOUNTS_EMPLOYEES_READ]: "أكاونتات الموظفين",
  [PERMISSIONS.EXPENSES_READ]: "المصروفات",
  [PERMISSIONS.REQUESTS_READ]: "الطلبات",
  [PERMISSIONS.ACCOUNTS_REPORTS_READ]: "تقارير الأكاونتات",
  [PERMISSIONS.EMPLOYEES_REPORTS_READ]: "تقارير الموظفين",
  [PERMISSIONS.ACCOUNT_ADD]: "اضافة اكونت",
  [PERMISSIONS.ACCOUNT_DELETE]: "حذف",
  [PERMISSIONS.ACCOUNT_EDIT]: "تعديل",
  [PERMISSIONS.ACCOUNT_DETAILS]: "تفاصيل",
  [PERMISSIONS.SURANCE_ADD]: "إضافة اعتماد",
  [PERMISSIONS.BROKER_DELETE]: "حذف وسيط",
  [PERMISSIONS.BROKER_ADD]: "إضافة وسيط",
  [PERMISSIONS.BROKER_EDIT]: "تعديل وسيط",
  [PERMISSIONS.BROKER_DETAILS]: "تفاصيل وسيط",
};

/** Route → sidebar permission only (ظهور عنصر القائمة الجانبية) */
export const SIDEBAR_ROUTE_PERMISSIONS = {
  "/dashboard": [PERMISSIONS.DASHBOARD_NAV],
  "/drivers": [PERMISSIONS.DRIVERS_NAV],
  "/trips": [PERMISSIONS.TRIPLIST_NAV],
  "/reviews": [PERMISSIONS.REVIEWS_READ],
  "/conversations": [PERMISSIONS.SIDE_CHATS_READ],
  "/create-trip": [PERMISSIONS.TRIP_ADD_NAV],
  "/clients": [PERMISSIONS.CLIENTS_NAV],
  "/brokers": [PERMISSIONS.BROKERS_NAV],
  "/rewards": [PERMISSIONS.REWARDS_NAV],
  "/support": [PERMISSIONS.SUPPORT_NAV],
  "/notifications": [PERMISSIONS.NOTIFICATIONS_NAV],
  "/alerts": [PERMISSIONS.NOTIFICATIONS_NAV],
  "/activity": [PERMISSIONS.ACTIVITY_NAV],
  "/changelog": [PERMISSIONS.CHANGELOG_READ],
  "/approvals": [PERMISSIONS.APPROVALS_NAV],
  "/authorizations": [PERMISSIONS.SURANCES_READ],
  "/permissions": [PERMISSIONS.PERMISSIONS_NAV],
  "/users": [PERMISSIONS.USERS_NAV],
  "/accounts-users": [PERMISSIONS.ACCOUNTS_NAV],
  "/employee-profile": [PERMISSIONS.EMPLOYEE_PROFILE_READ],
  "/system": [PERMISSIONS.SYSTEM_NAV],
  "/settings": [PERMISSIONS.SETTINGS_NAV],
};

/** Route → required permission (any one of listed).
 * عناصر الـ sidebar تعتمد على صلاحية الـ sidebar فقط (perm:ID)،
 * حتى لا تظهر الصفحة من صلاحيات الإجراءات الفرعية وحدها.
 */
export const ROUTE_PERMISSIONS = {
  "/dashboard": [PERMISSIONS.DASHBOARD_NAV],
  "/trips": [PERMISSIONS.TRIPLIST_NAV],
  "/create-trip": [PERMISSIONS.TRIP_ADD_NAV],
  "/new-trip": [PERMISSIONS.TRIP_ADD_NAV],
  "/clients": [PERMISSIONS.CLIENTS_NAV],
  "/drivers": [PERMISSIONS.DRIVERS_NAV],
  "/brokers": [
    PERMISSIONS.BROKERS_NAV,
    PERMISSIONS.BROKER_ADD,
    PERMISSIONS.BROKER_EDIT,
    PERMISSIONS.BROKER_DELETE,
    PERMISSIONS.BROKER_DETAILS,
  ],
  "/rewards": [PERMISSIONS.REWARDS_NAV],
  "/support": [PERMISSIONS.SUPPORT_NAV],
  "/notifications": [PERMISSIONS.NOTIFICATIONS_NAV],
  "/alerts": [PERMISSIONS.NOTIFICATIONS_NAV],
  "/activity": [PERMISSIONS.ACTIVITY_NAV],
  "/approvals": [PERMISSIONS.APPROVALS_NAV],
  "/authorizations": [PERMISSIONS.SURANCES_READ, PERMISSIONS.SURANCE_ADD],
  "/permissions": [PERMISSIONS.PERMISSIONS_NAV],
  "/users": [PERMISSIONS.USERS_NAV],
  "/accounts-users": [PERMISSIONS.ACCOUNTS_NAV],
  "/reports": [
    PERMISSIONS.REPORTS_NAV,
    PERMISSIONS.ACCOUNTS_REPORTS_READ,
    PERMISSIONS.EMPLOYEES_REPORTS_READ,
  ],
  "/reports/accounts": [PERMISSIONS.ACCOUNTS_REPORTS_READ],
  "/reports/employees": [PERMISSIONS.EMPLOYEES_REPORTS_READ],
  "/employee-profile": [PERMISSIONS.EMPLOYEE_PROFILE_READ],
  "/reviews": [PERMISSIONS.REVIEWS_READ],
  "/conversations": [PERMISSIONS.SIDE_CHATS_READ],
  "/system": [PERMISSIONS.SYSTEM_NAV],
  "/changelog": [PERMISSIONS.CHANGELOG_READ],
  "/accounts": [
    PERMISSIONS.ACCOUNTS_MONEY_NAV,
    PERMISSIONS.DRIVERS_ACCOUNTS_READ,
    PERMISSIONS.PAYMENTS_READ,
    PERMISSIONS.ACCOUNTS_EMPLOYEES_READ,
    PERMISSIONS.EXPENSES_READ,
    PERMISSIONS.REQUESTS_READ,
  ],
  "/accounts/drivers": [PERMISSIONS.DRIVERS_ACCOUNTS_READ],
  "/accounts/payments": [PERMISSIONS.PAYMENTS_READ],
  "/accounts/employees": [PERMISSIONS.ACCOUNTS_EMPLOYEES_READ],
  "/accounts/refunds": [PERMISSIONS.PAYMENTS_READ],
  "/accounts/expenses": [PERMISSIONS.EXPENSES_READ],
  "/accounts/requests": [PERMISSIONS.REQUESTS_READ],
  "/accounts/requests/withdrawal": [PERMISSIONS.REQUESTS_READ],
  "/accounts/requests/refund": [PERMISSIONS.REQUESTS_READ],
  "/settings": [PERMISSIONS.SETTINGS_NAV],
};

/** Admin-only routes (RoleGuard) */
export const ADMIN_ONLY_ROUTES = [
  "/users",
  "/accounts-users",
  "/permissions",
  "/activity",
  "/system",
];

/** توسيع الصلاحيات القديمة إلى صلاحيات فرعية */
export function expandPermissions(permissions = []) {
  if (!permissions?.length) return [];
  if (permissions.includes("*")) return ["*"];

  const set = new Set(permissions);
  const add = (...keys) => keys.forEach((k) => set.add(k));

  if (set.has(PERMISSIONS.REWARDS_READ)) {
    add(PERMISSIONS.REWARDS_SETTINGS_READ);
  }
  if (set.has(PERMISSIONS.REWARDS_SETTINGS_READ)) {
    add(PERMISSIONS.REWARDS_READ);
  }
  if (set.has(PERMISSIONS.REWARDS_CODE_EDIT)) {
    add(PERMISSIONS.REWARDS_EDIT);
  }
  if (set.has(PERMISSIONS.REWARDS_EDIT)) {
    add(
      PERMISSIONS.REWARDS_SETTINGS_READ,
      PERMISSIONS.REWARDS_CODE_CREATE,
      PERMISSIONS.REWARDS_CODE_EDIT,
      PERMISSIONS.REWARDS_CODE_DELETE,
      PERMISSIONS.REWARDS_CODE_TOGGLE
    );
  }
  if (set.has(PERMISSIONS.SUPPORT_READ)) add(PERMISSIONS.SUPPORT_TICKETS_READ);
  if (set.has(PERMISSIONS.SUPPORT_EDIT)) {
    add(
      PERMISSIONS.SUPPORT_TICKETS_READ,
      PERMISSIONS.SUPPORT_TICKETS_CREATE,
      PERMISSIONS.SUPPORT_TICKETS_REPLY,
      PERMISSIONS.SUPPORT_TICKETS_CLOSE,
      PERMISSIONS.SUPPORT_TICKETS_ESCALATE
    );
  }
  if (set.has(PERMISSIONS.TRIPS_READ)) {
    add(
      PERMISSIONS.TRIPS_ADS_READ,
      PERMISSIONS.TRIPS_VIEW_DETAILS
    );
  }
  if (set.has(PERMISSIONS.TRIPS_EDIT)) {
    add(PERMISSIONS.TRIPS_PAYMENT_ADD, PERMISSIONS.TRIPS_STATUS_CHANGE);
  }
  if (set.has(PERMISSIONS.TRIPS_CREATE)) add(PERMISSIONS.TRIPS_ADS_PUBLISH);
  if (set.has(PERMISSIONS.TRIPS_ADS_CREATE)) add(PERMISSIONS.TRIPS_ADS_PUBLISH);
  if (set.has(PERMISSIONS.TRIPS_DELETE)) add(PERMISSIONS.TRIPS_CANCEL, PERMISSIONS.TRIPS_ADS_DELETE);
  if (set.has(PERMISSIONS.DRIVERS_EDIT)) add(PERMISSIONS.DRIVERS_SUSPEND);
  if (set.has(PERMISSIONS.DRIVERS_SUSPEND)) add(PERMISSIONS.DRIVERS_EDIT);
  if (set.has(PERMISSIONS.APPROVALS_READ)) add(PERMISSIONS.APPROVALS_EDIT);
  if (set.has(PERMISSIONS.APPROVALS_EDIT)) add(PERMISSIONS.APPROVALS_READ);

  return [...set];
}

export function hasPermission(userPermissions, permission) {
  if (!permission) return true;
  const expanded = expandPermissions(userPermissions);
  if (!expanded.length) return false;
  if (expanded.includes("*")) return true;
  return expanded.includes(permission);
}

/** تحقق بمعرّف صلاحية API مباشرة (perm:47) */
export function hasPermissionId(userPermissions, permissionId) {
  if (permissionId == null) return true;
  return hasPermission(userPermissions, `perm:${permissionId}`);
}

export function hasAnyPermission(userPermissions, permissions = []) {
  if (!permissions.length) return true;
  return permissions.some((p) => hasPermission(userPermissions, p));
}

export function canAccessSidebarRoute(userPermissions, pathname) {
  const expanded = expandPermissions(userPermissions);
  if (expanded.includes("*")) return true;
  const perms = SIDEBAR_ROUTE_PERMISSIONS[pathname];
  if (!perms?.length) return false;
  return perms.some((p) => expanded.includes(p));
}

export function canAccessRoute(userPermissions, pathname) {
  const expanded = expandPermissions(userPermissions);
  if (expanded.includes("*")) return true;

  if (pathname === "/accounts" || pathname.startsWith("/accounts/")) {
    if (!expanded.includes(PERMISSIONS.ACCOUNTS_MONEY_NAV)) return false;
  }

  if (pathname === "/reports" || pathname.startsWith("/reports/")) {
    if (!expanded.includes(PERMISSIONS.REPORTS_NAV)) return false;
  }

  const key = Object.keys(ROUTE_PERMISSIONS)
    .filter((route) => pathname === route || pathname.startsWith(`${route}/`))
    .sort((a, b) => b.length - a.length)[0];
  if (!key) return true;
  return hasAnyPermission(userPermissions, ROUTE_PERMISSIONS[key]);
}
