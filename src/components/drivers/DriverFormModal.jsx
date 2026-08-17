import { useState, useEffect, useMemo } from "react";
import AppModal from "../ui/AppModal";
import {
  sanitizePhoneInputFiveStart,
  validatePhoneTenDigitsFiveStart,
  normalizeSaudiPhoneForInputFiveStart,
  validateEmail,
  sanitizeIbanInput,
  validateSaudiIban,
  SAUDI_IBAN_DIGITS,
} from "../../lib/phoneValidation.js";
import { fetchCities } from "../../services/cityService.js";
import {
  useNationalities,
  resolveNationalityId,
  resolveNationalityLabel,
} from "../../hooks/useNationalities.js";
import { getDriverBankingData, saveDriverBankingData, bankingStatusFromBalance, isWalletBalanceDebtor } from "../../lib/driverBanking.js";
import { createDriverRecord, updateDriverRecord } from "../../services/driverService.js";
import { fetchAllDrivers } from "../../services/driverSaleChatService.js";

const DRIVER_ID_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const DRIVER_ID_LENGTH = 10;

const createDriverId = () => {
  const values = new Uint32Array(DRIVER_ID_LENGTH);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(values);
  } else {
    values.forEach((_, index) => {
      values[index] = Math.floor(Math.random() * DRIVER_ID_ALPHABET.length);
    });
  }

  return Array.from(values, value => DRIVER_ID_ALPHABET[value % DRIVER_ID_ALPHABET.length]).join("");
};

const createUniqueDriverId = (drivers = []) => {
  const usedIds = new Set(drivers.map(driver => String(driver.id)));
  let id = createDriverId();

  while (usedIds.has(id)) {
    id = createDriverId();
  }

  return id;
};

// ── Driver Form Modal (Add / Edit) ───────────────────────────
const GENDER_OPTIONS = ["ذكر", "أنثى"];
const normalizeGender = (gender) => {
  const value = String(gender ?? "").trim().toLowerCase();
  if (value === "ذكر" || value === "male" || value === "m") return "ذكر";
  if (value === "أنثى" || value === "انثى" || value === "female" || value === "f") return "أنثى";
  return "";
};
const genderToApiValue = (gender) => {
  if (gender === "ذكر") return "male";
  if (gender === "أنثى") return "female";
  return "";
};

const ibanDigitsFromApi = (iban) => {
  const raw = String(iban ?? "").trim().toUpperCase();
  if (raw.startsWith("SA")) return sanitizeIbanInput(raw.slice(2));
  return sanitizeIbanInput(raw);
};

const DRIVER_REQUIRED_FIELDS = [
  ["name", "اسم السائق"],
  ["address", "المدينة"],
  ["nationality", "الجنسية"],
  ["bank_name", "اسم البنك"],
  ["account_owner", "اسم صاحب الحساب"],
  ["car_type", "نوع السيارة"],
  ["car_model", "موديل السيارة"],
];

const DRIVER_REQUIRED_FILES = [];

// Field helper — خارج المودال عشان ميتعملش re-mount كل render
const FormField = ({ label, value, onChange, type = "text", placeholder = "", required, dir, invalid, hint, maxLength, inputMode, disabled = false }) => (
  <div className="space-y-1.5">
    <label className="text-xs text-gray-500 block text-right">
      {label}{required ? " *" : ""}
    </label>
    <input
      type={type}
      value={value}
      onChange={onChange}
      placeholder={placeholder || label}
      required={required}
      dir={dir}
      maxLength={maxLength}
      inputMode={inputMode}
      disabled={disabled}
      className={`w-full border rounded-xl px-3 py-2.5 text-sm focus:outline-none bg-white text-right placeholder-gray-300 disabled:bg-gray-50 disabled:text-gray-400 ${
        invalid ? "border-red-300 focus:border-red-400" : "border-gray-200 focus:border-[#c9a84c]"
      }`}
    />
    {hint && (
      <p className={`text-[11px] text-right ${invalid ? "text-red-600" : "text-gray-400"}`}>{hint}</p>
    )}
  </div>
);

const SaudiPhoneField = ({ value, onChange, invalid, hint }) => (
  <div className="space-y-1.5">
    <label className="text-xs text-gray-500 block text-right">رقم الهاتف *</label>
    <div className="flex gap-2" dir="ltr">
      <span className="shrink-0 flex items-center px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm text-gray-600 font-medium">
        +966
      </span>
      <input
        type="tel"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(sanitizePhoneInputFiveStart(e.target.value))}
        placeholder="5xxxxxxxx"
        maxLength={9}
        required
        className={`flex-1 rounded-xl border px-3 py-2.5 text-sm focus:outline-none bg-white text-left placeholder-gray-300 ${
          invalid ? "border-red-300 focus:border-red-400" : "border-gray-200 focus:border-[#c9a84c]"
        }`}
      />
    </div>
    {hint && (
      <p className={`text-[11px] text-right ${invalid ? "text-red-600" : "text-gray-400"}`}>{hint}</p>
    )}
  </div>
);

const SaudiIbanField = ({ value, onChange, invalid, hint }) => (
  <div className="space-y-1.5">
    <label className="text-xs text-gray-500 block text-right">الآيبان *</label>
    <div className="flex gap-2" dir="ltr">
      <span className="shrink-0 flex items-center px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm text-gray-600 font-medium">
        SA
      </span>
      <input
        type="text"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(sanitizeIbanInput(e.target.value))}
        placeholder={"0".repeat(SAUDI_IBAN_DIGITS)}
        maxLength={SAUDI_IBAN_DIGITS}
        required
        className={`flex-1 rounded-xl border px-3 py-2.5 text-sm focus:outline-none bg-white text-left placeholder-gray-300 tracking-wider ${
          invalid ? "border-red-300 focus:border-red-400" : "border-gray-200 focus:border-[#c9a84c]"
        }`}
      />
    </div>
    {hint && (
      <p className={`text-[11px] text-right ${invalid ? "text-red-600" : "text-gray-400"}`}>{hint}</p>
    )}
  </div>
);

const GenderSelect = ({ value, onChange }) => (
  <div className="space-y-1.5">
    <label className="text-xs text-gray-500 block text-right">الجنس *</label>
    <select
      value={value}
      onChange={onChange}
      required
      className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#c9a84c] bg-white text-right appearance-none"
    >
      <option value="" disabled hidden>
        اختر الجنس
      </option>
      {GENDER_OPTIONS.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  </div>
);

const SelectField = ({ label, value, onChange, options, placeholder, required, loading, disabled = false, extraOption }) => (
  <div className="space-y-1.5">
    <label className="text-xs text-gray-500 block text-right">
      {label}
      {required ? " *" : ""}
    </label>
    <select
      value={value}
      onChange={onChange}
      required={required}
      disabled={loading || disabled}
      className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#c9a84c] bg-white text-right appearance-none disabled:bg-gray-50 disabled:text-gray-400 disabled:opacity-100"
    >
      <option value="" disabled hidden>
        {placeholder}
      </option>
      {extraOption && !options.some((o) => o === extraOption || o?.name === extraOption) && (
        <option value={extraOption}>{extraOption}</option>
      )}
      {options.map((opt) => {
        const val = typeof opt === "string" ? opt : opt.name;
        const key = typeof opt === "string" ? opt : opt.id ?? opt.name;
        return (
          <option key={key} value={val}>
            {val}
          </option>
        );
      })}
    </select>
  </div>
);

const FileUpload = ({ label, name, files, onFileChange }) => {
  const file = files?.[name] || null;
  const [previewUrl, setPreviewUrl] = useState("");

  useEffect(() => {
    if (!file) {
      setPreviewUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <div className="space-y-1.5">
      <label className="text-xs text-gray-500 block text-right">{label}</label>
      <label className="relative flex flex-col items-center justify-center gap-2 w-full min-h-[7.5rem] border-2 border-dashed border-gray-200 rounded-xl py-3 px-3 cursor-pointer hover:bg-gray-50 text-gray-400 text-xs transition-colors overflow-hidden">
        {previewUrl ? (
          <>
            <img
              src={previewUrl}
              alt={file?.name || label}
              className="max-h-28 w-auto max-w-full rounded-lg object-contain border border-gray-100 bg-white shadow-sm"
            />
            <span className="text-[#c9a84c] font-medium text-center px-2 truncate max-w-full" title={file?.name}>
              {file?.name}
            </span>
            <span className="text-[10px] text-gray-400">اضغط لتغيير الصورة</span>
            <button
              type="button"
              className="absolute top-2 left-2 rounded-lg bg-white/90 border border-gray-200 text-gray-500 hover:text-red-600 hover:border-red-200 px-2 py-1 text-[10px] font-medium shadow-sm"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onFileChange(name, null);
              }}
            >
              إزالة
            </button>
          </>
        ) : (
          <>
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"/></svg>
            <span>اختر ملف الصورة او سحبها هنا</span>
          </>
        )}
        <input
          type="file"
          className="hidden"
          accept="image/*"
          onChange={(e) => {
            const next = e.target.files?.[0] || null;
            onFileChange(name, next);
            e.target.value = "";
          }}
        />
      </label>
    </div>
  );
};

export default function DriverFormModal({ isOpen, onClose, driverData, onSaved, onToast, stackAbove = false, initialPhone = "" }) {
  const isEditing = Boolean(driverData);
  const [form, setForm] = useState({
    name:"", phone:"", address:"", nationality:"", gender:"", email:"",
    bank_name:"", account_owner:"", bank_account_number:"", iban:"",
    banking_status:"مؤهل", balance:"0",
    car_type:"", car_model:"", vehicle_size:""
  });
  const [fileMap, setFileMap] = useState({});
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [cities, setCities] = useState([]);
  const [citiesLoading, setCitiesLoading] = useState(false);
  const {
    items: nationalityItems,
    names: nationalityOptions,
    loading: nationalitiesLoading,
  } = useNationalities(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    setSuccess(false);
    setFileMap({});
    if (driverData) {
      const banking = getDriverBankingData(driverData);
      setForm({
        name: driverData.name||"", phone: normalizeSaudiPhoneForInputFiveStart(driverData.phone||""),
        address: driverData.address||"",
        nationality: resolveNationalityLabel(driverData.nationality, nationalityItems) || String(driverData.nationality || ""),
        gender: normalizeGender(driverData.gender), email: driverData.email||"",
        bank_name: driverData.bank_name || driverData.bank_status || "",
        account_owner: driverData.account_owner || driverData.account_holder_name || "",
        bank_account_number:
          driverData.bank_account_number
          || driverData.driver_bank_account_number
          || "",
        iban: ibanDigitsFromApi(driverData.iban),
        banking_status: banking.bankingStatus,
        balance: String(
          banking.balance ?? driverData.wallet_balance ?? driverData.balance ?? 0
        ),
        car_type: driverData.car_type||"", car_model: driverData.car_model||"",
        vehicle_size: driverData.vehicle_size||""
      });
    } else {
      setForm({
        name:"",
        phone: normalizeSaudiPhoneForInputFiveStart(initialPhone || ""),
        address:"", nationality:"", gender:"", email:"",
        bank_name:"", account_owner:"", bank_account_number:"", iban:"",
        banking_status:"مؤهل", balance:"0",
        car_type:"", car_model:"", vehicle_size:"",
      });
    }
  }, [isOpen, driverData?.id, initialPhone]);

  // لما تتحمّل الجنسيات: حوّل id المحفوظ لاسم للعرض في الـ select
  useEffect(() => {
    if (!isOpen || !driverData || !nationalityItems.length) return;
    const label = resolveNationalityLabel(driverData.nationality, nationalityItems);
    if (!label) return;
    setForm((f) => (f.nationality === label ? f : { ...f, nationality: label }));
  }, [isOpen, driverData?.id, nationalityItems]);

  useEffect(() => {
    if (!isOpen) return;
    const ctrl = new AbortController();
    setCitiesLoading(true);
    fetchCities(ctrl.signal)
      .then(setCities)
      .catch(() => setCities([]))
      .finally(() => setCitiesLoading(false));
    return () => ctrl.abort();
  }, [isOpen]);

  const u = (k) => (e) => setForm(f => ({...f, [k]: e.target.value}));
  const setPhone = (phone) => setForm((f) => ({ ...f, phone }));
  const setIban = (iban) => setForm((f) => ({ ...f, iban }));
  const onFileChange = (k, file) => setFileMap(f => ({...f, [k]: file}));
  const isGenderSelected = GENDER_OPTIONS.includes(form.gender);

  const phoneValidation = useMemo(() => validatePhoneTenDigitsFiveStart(form.phone), [form.phone]);
  const emailValidation = useMemo(() => validateEmail(form.email ?? ""), [form.email]);
  const ibanValidation = useMemo(() => validateSaudiIban(form.iban), [form.iban]);

  const phoneInvalid = String(form.phone ?? "").length > 0 && !phoneValidation.valid;
  const emailInvalid = String(form.email ?? "").trim().length > 0 && !emailValidation.valid;
  const ibanInvalid = String(form.iban ?? "").length > 0 && !ibanValidation.valid;
  const bankingValid =
    form.banking_status === "مؤهل"
    || (form.banking_status === "غير مؤهل" && isWalletBalanceDebtor(form.balance));

  const missingRequiredLabels = useMemo(() => {
    if (isEditing) return [];
    const missing = [];
    for (const [key, label] of DRIVER_REQUIRED_FIELDS) {
      if (!String(form[key] ?? "").trim()) missing.push(label);
    }
    if (!phoneValidation.valid) missing.push("رقم الهاتف");
    if (!isGenderSelected) missing.push("الجنس");
    if (!ibanValidation.valid) missing.push("الآيبان");
    if (!bankingValid) missing.push("قانونية الاسناد / رصيد المحفظة");
    if (!String(form.vehicle_size ?? "").trim()) missing.push("حجم السيارة");
    for (const [key, label] of DRIVER_REQUIRED_FILES) {
      if (!fileMap[key]) missing.push(label);
    }
    return missing;
  }, [isEditing, form, fileMap, isGenderSelected, phoneValidation.valid, ibanValidation.valid, bankingValid]);

  const isCreateFormValid = useMemo(() => {
    if (emailInvalid) return false;
    if (isEditing) {
      return isGenderSelected && phoneValidation.valid && bankingValid;
    }
    return missingRequiredLabels.length === 0 && !emailInvalid;
  }, [isEditing, isGenderSelected, phoneValidation.valid, bankingValid, emailInvalid, missingRequiredLabels]);

  const validateBeforeSubmit = () => {
    if (emailInvalid) {
      onToast?.("error", emailValidation.message || "البريد الإلكتروني غير صحيح");
      return false;
    }
    if (isEditing) {
      if (!isGenderSelected) {
        onToast?.("error", "يرجى اختيار الجنس");
        return false;
      }
      if (!phoneValidation.valid) {
        onToast?.("error", phoneValidation.message || "رقم الهاتف غير صحيح");
        return false;
      }
      if (!bankingValid) {
        onToast?.("error", "غير المؤهل يتطلب رصيداً سالباً (مديونية)");
        return false;
      }
      return true;
    }

    if (missingRequiredLabels.length > 0) {
      onToast?.("error", `نواقص مطلوبة: ${missingRequiredLabels.join("، ")}`);
      return false;
    }
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateBeforeSubmit()) return;
    setSaving(true);
    try {
      const { banking_status: bankingStatusRaw, balance: balanceRaw, account_owner, bank_account_number, ...driverFields } = form;
      const bankingStatus = bankingStatusRaw === "غير مؤهل" ? "غير مؤهل" : "مؤهل";
      const balance = balanceRaw;
      const walletBalance = Number(balance) || 0;
      const nationalityId = resolveNationalityId(form.nationality, nationalityItems);
      const selectedCity = cities.find((c) => String(c.name) === String(form.address));
      const cityId = selectedCity?.id != null ? Number(selectedCity.id) || selectedCity.id : 1;
      const ibanNormalized = ibanValidation.normalized ?? form.iban;
      // لم يعد رقم الحساب حقل منفصل — نستخدم الآيبان إن وُجد
      const accountNumberForApi = String(bank_account_number || ibanNormalized || "").trim();

      const apiForm = {
        ...driverFields,
        phone: phoneValidation.normalized ?? form.phone,
        email: String(form.email ?? "").trim()
          ? (emailValidation.normalized ?? form.email)
          : "",
        iban: ibanNormalized,
        gender: genderToApiValue(form.gender),
        nationality: nationalityId,
        address: form.address,
        city_id: cityId,
        region: cityId,
        // الحقول المالية حسب الـ API (create / update)
        account_owner,
        account_holder_name: account_owner,
        bank_account_number: accountNumberForApi,
        driver_bank_account_number: accountNumberForApi,
        wallet_balance: walletBalance,
        bank_status: bankingStatus,
        banking_status: bankingStatus,
        balance: walletBalance,
      };

      if (isEditing) {
        // تعديل سائق — FormData عشان الصور + الحقول المالية
        const fd = new FormData();
        // الحقول المالية لازم تتبعت حتى لو الرصيد 0
        const financialKeys = new Set([
          "wallet_balance",
          "balance",
          "bank_status",
          "banking_status",
          "account_owner",
          "account_holder_name",
          "bank_account_number",
          "driver_bank_account_number",
          "bank_name",
          "iban",
        ]);
        Object.entries(apiForm).forEach(([k, v]) => {
          if (financialKeys.has(k)) {
            fd.append(k, v == null ? "" : String(v));
            return;
          }
          if (v !== "" && v !== null && v !== undefined) fd.append(k, v);
        });
        Object.entries(fileMap).forEach(([k, file]) => { if (file) fd.append(k, file); });
        const res = await updateDriverRecord(driverData.id, fd);
        if (res.ok || res.status < 500) {
          saveDriverBankingData(driverData.id, {
            bankingStatus,
            balance: walletBalance,
          });
          setSuccess(true);
          onSaved({
            ...(driverData || {}),
            ...apiForm,
            id: driverData.id,
            wallet_balance: walletBalance,
            bank_status: bankingStatus,
            banking_status: bankingStatus,
            account_holder_name: account_owner,
            driver_bank_account_number: bank_account_number,
          });
          onToast?.("success", "تم تعديل بيانات السائق بنجاح");
          setTimeout(() => { setSuccess(false); onClose(); }, 800);
        } else {
          const err = await res.json().catch(() => ({}));
          const msg =
            (typeof err?.errors === "object"
              ? Object.values(err.errors).flat().join(" — ")
              : null) ||
            err?.message ||
            "حدث خطأ أثناء التعديل";
          onToast?.("error", msg);
        }
      } else {
        const existingDrivers = await fetchAllDrivers().catch(() => []);
        const driverId = createUniqueDriverId(Array.isArray(existingDrivers) ? existingDrivers : []);

        const payload = {
          id:        driverId,
          fcm_token: `web_${driverId}`,
          ...apiForm,
        };

        // Always use FormData so the server accepts the request
        const fd = new FormData();
        Object.entries(payload).forEach(([k, v]) => {
          if (v !== "" && v !== null && v !== undefined) fd.append(k, v);
        });
        Object.entries(fileMap).forEach(([k, file]) => {
          if (file) fd.append(k, file);
        });

        const res = await createDriverRecord(fd);

        if (res.ok) {
          const refreshedDrivers = await fetchAllDrivers().catch(() => []);
          const driverExists = Array.isArray(refreshedDrivers) && refreshedDrivers.some(driver => String(driver.id) === driverId);

          if (!driverExists) {
            // قد يتأخر ظهور السائق في قائمة الأكونت — نعتبر الإضافة نجحت
            saveDriverBankingData(driverId, {
              bankingStatus,
              balance: walletBalance,
            });
            setSuccess(true);
            onSaved({ id: driverId, name: form.name, phone: apiForm.phone, ...apiForm });
            onToast?.("success", "تم إضافة السائق بنجاح");
            setTimeout(() => { setSuccess(false); onClose(); }, 800);
            return;
          }

          const createdDriver = refreshedDrivers.find((driver) => String(driver.id) === driverId);

          saveDriverBankingData(driverId, {
            bankingStatus,
            balance: walletBalance,
          });
          setSuccess(true);
          onSaved(createdDriver ?? { id: driverId, name: form.name, phone: apiForm.phone });
          onToast?.("success", "تم إضافة السائق بنجاح");
          setTimeout(() => { setSuccess(false); onClose(); }, 800);
        } else {
          const err = await res.json().catch(() => ({}));
          const msg =
            (typeof err?.errors === "object"
              ? Object.values(err.errors).flat().join(" — ")
              : null) ||
            err?.message ||
            `حدث خطأ أثناء الإضافة (${res.status})`;
          onToast?.("error", msg);
        }
      }
    } catch (err) { console.error(err); onToast?.("error", err.message || "حدث خطأ، حاول مجدداً"); }
    finally { setSaving(false); }
  };

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "تعديل بيانات السائق" : "إضافة سائق جديد"}
      isSubmitting={saving}
      size="xl"
      zIndex={stackAbove ? 10050 : 9999}
    >
      <form onSubmit={handleSubmit} className="space-y-4 bg-gray-50/40 -mx-1 px-1">

          {/* المعلومات الشخصية */}
          <div className="bg-white rounded-xl border border-gray-100 p-4 space-y-3 shadow-sm">
            <h4 className="text-sm font-bold text-[#c9a84c] text-right">$ المعلومات الشخصية</h4>
            <div className="grid grid-cols-2 gap-3">
              <SaudiPhoneField
                value={form.phone}
                onChange={setPhone}
                invalid={phoneInvalid}
                hint={
                  phoneInvalid
                    ? phoneValidation.message
                    : form.phone
                      ? "9 أرقام تبدأ بـ 5 — مثال: 5xxxxxxxx"
                      : "كود السعودية +966 — 9 أرقام تبدأ بـ 5"
                }
              />
              <FormField label="اسم السائق" value={form.name} onChange={u("name")} placeholder="ادخل اسم السائق" required />
              <SelectField
                label="الجنسية"
                value={form.nationality}
                onChange={u("nationality")}
                options={nationalityOptions}
                placeholder={nationalitiesLoading ? "جاري تحميل الجنسيات..." : "اختر الجنسية"}
                required
                loading={nationalitiesLoading}
                extraOption={form.nationality}
              />
              <SelectField
                label="المدينه"
                value={form.address}
                onChange={u("address")}
                options={cities}
                placeholder={citiesLoading ? "جاري تحميل المدن..." : "اختر المدينة"}
                required
                loading={citiesLoading}
                extraOption={form.address}
              />
              <GenderSelect value={form.gender} onChange={u("gender")}/>
              <FormField
                label="البريد الإلكتروني"
                value={form.email}
                onChange={u("email")}
                type="email"
                placeholder="example@email.com (اختياري)"
                dir="ltr"
                invalid={emailInvalid}
                hint={emailInvalid ? emailValidation.message : "اختياري — مثال: name@domain.com"}
              />
            </div>
            <FileUpload label="صورة الهوية (اختياري)" name="identity_image" files={fileMap} onFileChange={onFileChange}/>
          </div>

          {/* المعلومات المالية */}
          <div className="bg-white rounded-xl border border-gray-100 p-4 space-y-3 shadow-sm">
            <h4 className="text-sm font-bold text-[#c9a84c] text-right">$ المعلومات المالية</h4>
            <div className="grid grid-cols-2 gap-3">
              <SelectField
                label="قانونية الاسناد"
                value={form.banking_status}
                onChange={(e) => {
                  const status = e.target.value;
                  setForm((current) => ({
                    ...current,
                    banking_status: status,
                  }));
                }}
                options={["مؤهل", "غير مؤهل"]}
                placeholder="اختر قانونية الاسناد"
                required
              />
              <FormField
                label="رصيد المحفظة"
                value={form.balance}
                onChange={(e) => {
                  const v = e.target.value;
                  setForm((current) => ({
                    ...current,
                    balance: v,
                    banking_status: bankingStatusFromBalance(v),
                  }));
                }}
                type="number"
                placeholder="0"
                required={form.banking_status === "غير مؤهل"}
                inputMode="decimal"
                invalid={form.banking_status === "غير مؤهل" && !isWalletBalanceDebtor(form.balance)}
                hint={
                  form.banking_status === "غير مؤهل"
                    ? "أدخل رصيداً سالباً (مثال: -500) للمديونية"
                    : "رصيد المحفظة — سالب فقط يجعل الحالة غير مؤهل"
                }
              />
            </div>
            <FormField label="اسم البنك" value={form.bank_name} onChange={u("bank_name")} placeholder="ادخل اسم البنك" required={!isEditing} />
            <FormField label="اسم صاحب الحساب" value={form.account_owner} onChange={u("account_owner")} placeholder="ادخل اسم صاحب الحساب" required={!isEditing} />
            <p className="text-[10px] text-gray-400 text-right">لابد ان يتطابق مع اسم السائق</p>
            <SaudiIbanField
              value={form.iban}
              onChange={setIban}
              invalid={ibanInvalid}
              hint={
                ibanInvalid
                  ? ibanValidation.message
                  : `أرقام فقط — ${SAUDI_IBAN_DIGITS} رقماً بعد SA`
              }
            />
          </div>

          {/* معلومات السيارة */}
          <div className="bg-white rounded-xl border border-gray-100 p-4 space-y-3 shadow-sm">
            <h4 className="text-sm font-bold text-[#c9a84c] text-right">$ معلومات السيارة</h4>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="موديل السيارة" value={form.car_model} onChange={u("car_model")} placeholder="ادخل موديل السيارة" required={!isEditing} />
              <FormField label="نوع السيارة" value={form.car_type} onChange={u("car_type")} placeholder="ادخل نوع السيارة" required={!isEditing} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-gray-500 block text-right">حجم السيارة *</label>
              <select value={form.vehicle_size} onChange={u("vehicle_size")} required={!isEditing}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#c9a84c] bg-white text-right appearance-none">
                <option value="" disabled hidden>اختر حجم السيارة</option>
                <option value="صغيرة">صغيرة (4 ركاب)</option>
                <option value="متوسطه">متوسطة (5-6 ركاب)</option>
                <option value="كبيرة">كبيرة (7+ ركاب)</option>
              </select>
            </div>
            <FileUpload label="صورة السيارة (اختياري)" name="car_image" files={fileMap} onFileChange={onFileChange}/>
            <FileUpload label="صورة الرخصة (اختياري)" name="license_image" files={fileMap} onFileChange={onFileChange}/>
          </div>

          <button
            type="submit"
            disabled={saving || success || (isEditing ? !isCreateFormValid : false)}
            className={`w-full font-bold py-3 rounded-xl text-sm transition-colors ${success ? "bg-green-600 text-white" : "bg-[#4a4644] text-white hover:bg-black disabled:opacity-60"}`}
          >
            {success ? "✓ تم الحفظ بنجاح" : saving ? "جارٍ الحفظ..." : isEditing ? "حفظ التعديلات" : "إضافة سائق"}
          </button>
        </form>
    </AppModal>
  );
}
