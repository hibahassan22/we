import { useState, useEffect } from "react";
import { fetchNationalities } from "../services/nationalityService.js";

/**
 * يحمّل الجنسيات من إدارة النظام (id + name).
 * @param {boolean} [enabled=true]
 */
export function useNationalities(enabled = true) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(Boolean(enabled));
  const [error, setError] = useState("");

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return undefined;
    }
    const ctrl = new AbortController();
    setLoading(true);
    setError("");
    fetchNationalities(ctrl.signal)
      .then((list) => setItems(Array.isArray(list) ? list : []))
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setItems([]);
        setError(err?.message || "فشل تحميل الجنسيات");
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [enabled]);

  const names = items.map((n) => n.name).filter(Boolean);

  return { items, names, loading, error };
}

/** يحوّل اسم/رقم الجنسية إلى id للـ API */
export function resolveNationalityId(value, items = []) {
  const v = String(value ?? "").trim();
  if (!v) return "";
  if (items.some((n) => String(n.id) === v)) return v;
  const byName = items.find((n) => String(n.name) === v);
  return byName ? String(byName.id) : v;
}

/** يعرض اسم الجنسية من id أو الاسم */
export function resolveNationalityLabel(value, items = []) {
  const v = String(value ?? "").trim();
  if (!v) return "";
  const byId = items.find((n) => String(n.id) === v);
  if (byId) return byId.name;
  return v;
}
