import { Navigate } from "react-router-dom";
import { useAuthContext } from "../context/AuthContext.jsx";

/** توجيه / إلى أول مسار مسموح (بدون افتراض /dashboard) */
export default function HomeRedirect() {
  const { isLoaded, isSignedIn, access, permissionsLoading } = useAuthContext();

  if (!isLoaded || (isSignedIn && permissionsLoading)) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-[#f5f0e8]" dir="rtl">
        <div className="w-10 h-10 border-4 border-[#c9a84c] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isSignedIn) {
    return <Navigate to="/login" replace />;
  }

  const target = access?.firstRoute?.();
  if (!target) {
    return <Navigate to="/dashboard" replace />;
  }
  return <Navigate to={target} replace />;
}
