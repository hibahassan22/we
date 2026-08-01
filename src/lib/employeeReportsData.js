/** بيانات تقارير/بروفايل الموظفين — تجريبية إلى حين ربط API */

export const MONTH_LABELS = {
  "2026-07": "يوليو 2026",
  "2026-06": "يونيو 2026",
  "2026-05": "مايو 2026",
  "2026-04": "أبريل 2026",
};

export const CURRENT_MONTH = "2026-07";

const MONTH_FACTORS = {
  "2026-07": 1,
  "2026-06": 0.9,
  "2026-05": 0.85,
  "2026-04": 0.8,
};

export function emptyScope() {
  return {
    tripsCount: 0,
    tripsAmount: 0,
    newTripsCount: 0,
    newTripsAmount: 0,
    assignedCount: 0,
    assignedAmount: 0,
    refundsCount: 0,
    refundsAmount: 0,
    cancelledPercent: 0,
    completedPercent: 0,
  };
}

export function sumScope(acc, scope) {
  const cancelledSum = (acc._cancelledSum || 0) + (Number(scope.cancelledPercent) || 0);
  const completedSum = (acc._completedSum || 0) + (Number(scope.completedPercent) || 0);
  const count = (acc._count || 0) + 1;
  return {
    tripsCount: acc.tripsCount + (Number(scope.tripsCount) || 0),
    tripsAmount: acc.tripsAmount + (Number(scope.tripsAmount) || 0),
    newTripsCount: acc.newTripsCount + (Number(scope.newTripsCount) || 0),
    newTripsAmount: acc.newTripsAmount + (Number(scope.newTripsAmount) || 0),
    assignedCount: acc.assignedCount + (Number(scope.assignedCount) || 0),
    assignedAmount: acc.assignedAmount + (Number(scope.assignedAmount) || 0),
    refundsCount: acc.refundsCount + (Number(scope.refundsCount) || 0),
    refundsAmount: acc.refundsAmount + (Number(scope.refundsAmount) || 0),
    cancelledPercent: Math.round(cancelledSum / count),
    completedPercent: Math.round(completedSum / count),
    _cancelledSum: cancelledSum,
    _completedSum: completedSum,
    _count: count,
  };
}

export function targetPercentOfBase(employeeTarget, mainTarget) {
  const emp = Number(employeeTarget) || 0;
  const main = Number(mainTarget) || 0;
  if (main <= 0) return 0;
  return Math.round((emp / main) * 1000) / 10;
}

function scaleDetailScope(scope, factor) {
  const tripsAmount = Math.round((Number(scope?.tripsAmount) || 0) * factor);
  const refundsAmount = Math.round((Number(scope?.refundsAmount) || 0) * factor);
  return {
    tripsCount: Math.round((Number(scope?.tripsCount) || 0) * factor),
    newTripsCount: Math.round((Number(scope?.newTripsCount) || 0) * factor),
    assignedCount: Math.round((Number(scope?.assignedCount) || 0) * factor),
    refundsCount: Math.round((Number(scope?.refundsCount) || 0) * factor),
    refundsAmount,
    income: tripsAmount,
    net: Math.max(0, tripsAmount - refundsAmount),
  };
}

/** إحصائيات الشهر: داخل/خارج الأكونت */
export function getEmployeeMonthStats(employee, monthKey = CURRENT_MONTH) {
  if (employee?.monthlyStats?.[monthKey]) {
    return employee.monthlyStats[monthKey];
  }
  const factor = MONTH_FACTORS[monthKey] ?? 1;
  return {
    inside: scaleDetailScope(employee?.inside, factor),
    outside: scaleDetailScope(employee?.outside, factor),
  };
}

export const MOCK_EMPLOYEE_REPORTS = [
  {
    id: "e1",
    name: "أحمد محمد",
    phone: "0501112233",
    role: "موظف مبيعات",
    accountName: "أكونت المبيعات الرئيسي",
    accountPhone: "0501234567",
    monthlyTargets: {
      "2026-07": { employeeTarget: 45000, mainTarget: 150000 },
      "2026-06": { employeeTarget: 40000, mainTarget: 140000 },
      "2026-05": { employeeTarget: 38000, mainTarget: 130000 },
      "2026-04": { employeeTarget: 35000, mainTarget: 120000 },
    },
    inside: {
      tripsCount: 28, tripsAmount: 56000, newTripsCount: 12, newTripsAmount: 24000,
      assignedCount: 25, assignedAmount: 50000,
      refundsCount: 2, refundsAmount: 3000, cancelledPercent: 10, completedPercent: 82,
    },
    outside: {
      tripsCount: 14, tripsAmount: 28000, newTripsCount: 6, newTripsAmount: 12000,
      assignedCount: 13, assignedAmount: 26000,
      refundsCount: 1, refundsAmount: 1500, cancelledPercent: 15, completedPercent: 70,
    },
  },
  {
    id: "e2",
    name: "سارة علي",
    phone: "0502223344",
    role: "موظفة مبيعات",
    accountName: "أكونت المبيعات الرئيسي",
    accountPhone: "0501234567",
    monthlyTargets: {
      "2026-07": { employeeTarget: 35000, mainTarget: 150000 },
      "2026-06": { employeeTarget: 32000, mainTarget: 140000 },
      "2026-05": { employeeTarget: 30000, mainTarget: 130000 },
      "2026-04": { employeeTarget: 28000, mainTarget: 120000 },
    },
    inside: {
      tripsCount: 20, tripsAmount: 40000, newTripsCount: 8, newTripsAmount: 16000,
      assignedCount: 19, assignedAmount: 38000,
      refundsCount: 0, refundsAmount: 0, cancelledPercent: 6, completedPercent: 88,
    },
    outside: {
      tripsCount: 11, tripsAmount: 22000, newTripsCount: 4, newTripsAmount: 8000,
      assignedCount: 10, assignedAmount: 20000,
      refundsCount: 1, refundsAmount: 1200, cancelledPercent: 12, completedPercent: 80,
    },
  },
  {
    id: "e3",
    name: "خالد حسن",
    phone: "0503334455",
    role: "موظف دعم",
    accountName: "أكونت الدعم",
    accountPhone: "0559876543",
    monthlyTargets: {
      "2026-07": { employeeTarget: 25000, mainTarget: 80000 },
      "2026-06": { employeeTarget: 22000, mainTarget: 75000 },
      "2026-05": { employeeTarget: 20000, mainTarget: 70000 },
      "2026-04": { employeeTarget: 18000, mainTarget: 65000 },
    },
    inside: {
      tripsCount: 12, tripsAmount: 25000, newTripsCount: 5, newTripsAmount: 10000,
      assignedCount: 11, assignedAmount: 23000,
      refundsCount: 1, refundsAmount: 1800, cancelledPercent: 14, completedPercent: 72,
    },
    outside: {
      tripsCount: 7, tripsAmount: 15500, newTripsCount: 3, newTripsAmount: 6500,
      assignedCount: 6, assignedAmount: 13000,
      refundsCount: 1, refundsAmount: 1000, cancelledPercent: 18, completedPercent: 65,
    },
  },
  {
    id: "e4",
    name: "نورة عبدالله",
    phone: "0504445566",
    role: "موظفة مبيعات",
    accountName: "أكونت الدعم",
    accountPhone: "0559876543",
    monthlyTargets: {
      "2026-07": { employeeTarget: 30000, mainTarget: 80000 },
      "2026-06": { employeeTarget: 28000, mainTarget: 75000 },
      "2026-05": { employeeTarget: 26000, mainTarget: 70000 },
      "2026-04": { employeeTarget: 24000, mainTarget: 65000 },
    },
    inside: {
      tripsCount: 18, tripsAmount: 36000, newTripsCount: 7, newTripsAmount: 14000,
      assignedCount: 17, assignedAmount: 34000,
      refundsCount: 0, refundsAmount: 0, cancelledPercent: 4, completedPercent: 92,
    },
    outside: {
      tripsCount: 7, tripsAmount: 14000, newTripsCount: 2, newTripsAmount: 4000,
      assignedCount: 7, assignedAmount: 14000,
      refundsCount: 0, refundsAmount: 0, cancelledPercent: 7, completedPercent: 86,
    },
  },
  {
    id: "e5",
    name: "يوسف إبراهيم",
    phone: "0505556677",
    role: "موظف مبيعات",
    accountName: "أكونت الرياض",
    accountPhone: "0533344556",
    monthlyTargets: {
      "2026-07": { employeeTarget: 20000, mainTarget: 60000 },
      "2026-06": { employeeTarget: 18000, mainTarget: 55000 },
      "2026-05": { employeeTarget: 16000, mainTarget: 50000 },
      "2026-04": { employeeTarget: 15000, mainTarget: 48000 },
    },
    inside: {
      tripsCount: 9, tripsAmount: 15000, newTripsCount: 3, newTripsAmount: 5000,
      assignedCount: 8, assignedAmount: 13500,
      refundsCount: 2, refundsAmount: 3200, cancelledPercent: 20, completedPercent: 68,
    },
    outside: {
      tripsCount: 5, tripsAmount: 9200, newTripsCount: 2, newTripsAmount: 3600,
      assignedCount: 4, assignedAmount: 7500,
      refundsCount: 2, refundsAmount: 2400, cancelledPercent: 25, completedPercent: 60,
    },
  },
  {
    id: "e6",
    name: "hiba",
    phone: "0506667788",
    role: "موظفة مبيعات",
    accountName: "أكونت الرياض",
    accountPhone: "0533344556",
    monthlyTargets: {
      "2026-07": { employeeTarget: 15000, mainTarget: 60000 },
      "2026-06": { employeeTarget: 14000, mainTarget: 55000 },
      "2026-05": { employeeTarget: 12000, mainTarget: 50000 },
      "2026-04": { employeeTarget: 10000, mainTarget: 48000 },
    },
    inside: {
      tripsCount: 5, tripsAmount: 10500, newTripsCount: 2, newTripsAmount: 4200,
      assignedCount: 4, assignedAmount: 9000,
      refundsCount: 1, refundsAmount: 600, cancelledPercent: 9, completedPercent: 81,
    },
    outside: {
      tripsCount: 3, tripsAmount: 6300, newTripsCount: 1, newTripsAmount: 2100,
      assignedCount: 3, assignedAmount: 5700,
      refundsCount: 0, refundsAmount: 0, cancelledPercent: 12, completedPercent: 78,
    },
  },
];

export function findEmployeeById(id) {
  return MOCK_EMPLOYEE_REPORTS.find((e) => String(e.id) === String(id)) ?? null;
}
