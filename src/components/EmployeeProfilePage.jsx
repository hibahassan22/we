import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import EmployeeProfileContent from "./employees/EmployeeProfileContent.jsx";
import { MOCK_EMPLOYEE_REPORTS, findEmployeeById } from "../lib/employeeReportsData.js";

export default function EmployeeProfilePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlId = searchParams.get("id") || MOCK_EMPLOYEE_REPORTS[0]?.id || "";
  const [selectedId, setSelectedId] = useState(urlId);

  useEffect(() => {
    if (urlId) setSelectedId(urlId);
  }, [urlId]);

  const employee = findEmployeeById(selectedId) || MOCK_EMPLOYEE_REPORTS[0] || null;

  const selectEmployee = (id) => {
    setSelectedId(id);
    setSearchParams({ id: String(id) });
  };

  return (
    <div className="w-full space-y-5 pb-8" dir="rtl">
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5 text-right flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-800">بروفايل الموظفين</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            عرض بيانات الموظف والتارجت والأداء داخل/خارج الأكونت حسب الشهر
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <select
            value={employee?.id || ""}
            onChange={(e) => selectEmployee(e.target.value)}
            className="w-full h-10 border border-gray-200 rounded-xl px-3 text-sm bg-white text-right appearance-none focus:border-[#c9a84c] focus:outline-none"
          >
            {MOCK_EMPLOYEE_REPORTS.map((emp) => (
              <option key={emp.id} value={emp.id}>{emp.name}</option>
            ))}
          </select>
          <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-6">
        <EmployeeProfileContent employee={employee} />
      </div>
    </div>
  );
}
