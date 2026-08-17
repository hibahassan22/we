import { getIdToken } from "./authService.js";
import {
  appendApiActorToFormData,
  applyTrackingActorToFormData,
  fetchTrackingActor,
} from "../lib/assignmentContext.js";

const API_BASE = "/api";

async function driverAuthHeaders() {
  const token = await getIdToken();
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

/** إلحاق sale_id + account_id لتتبع سجل النشاطات */
export async function applyDriverActorTracking(fd, overrides = {}) {
  const tracking = await fetchTrackingActor(overrides);
  if (!tracking.sales_id) {
    throw new Error("لا يمكن تحديد الموظف — سجّل الدخول مرة أخرى");
  }
  applyTrackingActorToFormData(fd, tracking);
  appendApiActorToFormData(fd, null, tracking);
  return tracking;
}

/** POST /api/drivers — إضافة سائق مع تتبع sale_id / account_id */
export async function createDriverRecord(formData) {
  await applyDriverActorTracking(formData);
  const res = await fetch(`${API_BASE}/drivers`, {
    method: "POST",
    headers: await driverAuthHeaders(),
    body: formData,
  });
  return res;
}

/** POST /api/driverstest/update/{id} — تعديل سائق مع تتبع */
export async function updateDriverRecord(driverId, formData) {
  await applyDriverActorTracking(formData);
  const id = encodeURIComponent(String(driverId ?? "").trim());
  const res = await fetch(`${API_BASE}/driverstest/update/${id}`, {
    method: "POST",
    headers: await driverAuthHeaders(),
    body: formData,
  });
  return res;
}
