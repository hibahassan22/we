import { useState, useEffect, useMemo } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { useAuthContext } from "../../context/AuthContext.jsx";
import { assetUrl } from "../../lib/assetUrl.js";

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, loginWithAccountChoice, isLoaded, isSignedIn, access, permissionsLoading } = useAuthContext();

  const [step, setStep] = useState("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [accountOptions, setAccountOptions] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const from = useMemo(() => {
    const requested = location.state?.from?.pathname;
    if (requested && access?.canRoute?.(requested)) return requested;
    const home = access?.firstRoute?.();
    if (home && access?.canRoute?.(home)) return home;
    return "/dashboard";
  }, [location.state?.from?.pathname, access]);
  const resetSuccess = location.state?.resetSuccess;

  useEffect(() => {
    // أثناء اختيار الأكونت متودّيش للداشبورد — لازم المستخدم يختار أولاً
    if (!isLoaded || !isSignedIn || permissionsLoading || step === "account") return;
    navigate(from, { replace: true });
  }, [isLoaded, isSignedIn, permissionsLoading, navigate, from, step]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password) {
      setError("يرجى إدخال البريد الإلكتروني وكلمة المرور");
      return;
    }

    setLoading(true);
    try {
      const result = await loginWithAccountChoice(email, password);
      if (result.needsAccountPick) {
        if (!result.accounts?.length) {
          setError("تعذّر تحميل الأكونتات المتاحة. حاول مرة أخرى.");
          return;
        }
        setAccountOptions(result.accounts);
        setStep("account");
        return;
      }
      navigate(from, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleAccountSelect = async (account) => {
    setError("");
    setLoading(true);
    try {
      await login(email, password, account.id, account.name);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleBackToCredentials = () => {
    setStep("credentials");
    setAccountOptions([]);
    setError("");
  };

  return (
    <div className="min-h-screen bg-[#f5f0e8] flex items-center justify-center p-4" dir="rtl">
      {(loading || (isSignedIn && permissionsLoading && step !== "account")) && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#f5f0e8]/95 backdrop-blur-sm">
          <div className="w-14 h-14 border-4 border-[#c9a84c] border-t-transparent rounded-full animate-spin mb-4" />
          <p className="text-sm text-gray-600 font-medium">جارٍ تسجيل الدخول...</p>
        </div>
      )}
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8 gap-3">
          <div className="w-16 h-16 rounded-full overflow-hidden shadow-lg border-2 border-[#c9a84c]/30">
            <img src={assetUrl("judy.png")} alt="Drivo" className="w-full h-full object-cover" />
          </div>
          <div className="text-center">
            <h1 className="text-2xl font-extrabold text-[#c9a84c]">Drivo</h1>
            <p className="text-sm text-gray-500 mt-0.5">لوحة تحكم المشرفين</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-lg border border-gray-100 p-7">
          {step === "credentials" ? (
            <>
              <h2 className="text-base font-bold text-gray-800 mb-5">تسجيل الدخول</h2>

              {resetSuccess && (
                <div className="bg-green-50 border border-green-200 text-green-700 text-xs rounded-xl px-3 py-2.5 text-right mb-4">
                  تم تغيير كلمة المرور بنجاح — سجّل دخولك الآن
                </div>
              )}

              {error && (
                <div className="bg-red-50 border border-red-200 text-red-600 text-xs rounded-xl px-3 py-2.5 text-right mb-4">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-gray-600 block">البريد الإلكتروني</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="example@domain.com"
                    dir="ltr"
                    autoComplete="email"
                    className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:border-[#c9a84c] focus:outline-none placeholder-gray-300"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-gray-600 block">كلمة المرور</label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      dir="ltr"
                      autoComplete="current-password"
                      className="w-full border border-gray-200 rounded-xl px-4 py-2.5 pl-11 text-sm focus:border-[#c9a84c] focus:outline-none placeholder-gray-300"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      title={showPassword ? "إخفاء" : "إظهار"}
                      tabIndex={-1}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex justify-start">
                  <Link
                    to="/forgot-password"
                    className="text-xs text-[#c9a84c] hover:text-[#b8943f] font-medium"
                  >
                    نسيت كلمة المرور؟
                  </Link>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-[#c9a84c] hover:bg-[#b8943f] text-white font-bold py-3 rounded-xl text-sm transition-colors disabled:opacity-60 shadow-sm"
                >
                  {loading ? "جارٍ تسجيل الدخول..." : "تسجيل الدخول"}
                </button>
              </form>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleBackToCredentials}
                className="text-xs text-gray-500 hover:text-gray-700 mb-3"
              >
                ← رجوع
              </button>
              <h2 className="text-base font-bold text-gray-800 mb-1">اختر الأكونت</h2>
              <p className="text-xs text-gray-500 mb-5">
                حسابك مرتبط بأكثر من أكونت. اختر الأكونت — يظهر إن كنت عضواً أساسياً أو مؤقتاً في كل أكونت.
              </p>

              {error && (
                <div className="bg-red-50 border border-red-200 text-red-600 text-xs rounded-xl px-3 py-2.5 text-right mb-4">
                  {error}
                </div>
              )}

              <div className="space-y-2">
                {accountOptions.map((account) => (
                  <button
                    key={account.id}
                    type="button"
                    disabled={loading}
                    onClick={() => handleAccountSelect(account)}
                    className="w-full text-right border border-gray-200 hover:border-[#c9a84c] hover:bg-[#fdfaf3] rounded-xl px-4 py-3 transition-colors disabled:opacity-60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 text-right">
                        <span className="block text-sm font-semibold text-gray-800 truncate">{account.name}</span>
                        <span className="block text-[11px] text-gray-400 mt-0.5">
                          {account.isReplacement
                            ? (String(account.badge || "").includes("قريب")
                              ? "بديل مؤقت — لم تبدأ الفترة بعد"
                              : "دخول كعضو مؤقت (بديل)")
                            : "دخول كعضو أساسي"}
                        </span>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2.5 py-1 rounded-full shrink-0 ${
                          account.isReplacement
                            ? "bg-amber-50 text-amber-700 border border-amber-200"
                            : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        }`}
                      >
                        {account.badge || (account.isReplacement ? "عضو مؤقت" : "عضو أساسي")}
                      </span>
                    </div>
                  </button>
                ))}
              </div>

              {loading && (
                <p className="text-xs text-gray-500 text-center mt-4">جارٍ تسجيل الدخول...</p>
              )}
            </>
          )}

          <p className="text-[10px] text-gray-400 text-center mt-5">
            نظام داخلي — لا يمكن إنشاء حساب ذاتياً
          </p>
        </div>
      </div>
    </div>
  );
}
