/**
 * فك لينكات الخرائط المختصرة (maps.app.goo.gl) من السيرفر — المتصفح يفشل بسبب CORS.
 */
import { expandMapsInput } from "./mapsExpandCore.js";

export function registerMapsExpandRoutes(app) {
  const handler = async (req, res) => {
    try {
      const raw = String(
        req.body?.url ?? req.body?.q ?? req.query.url ?? req.query.q ?? "",
      ).trim();
      const result = await expandMapsInput(raw);
      if (!result.ok) {
        return res.status(result.status || 422).json(result);
      }
      return res.json(result);
    } catch (err) {
      console.error("[maps/expand]", err);
      return res.status(500).json({ ok: false, message: err.message || "فشل فك اللينك" });
    }
  };

  app.get("/api/admin/maps/expand", handler);
  app.post("/api/admin/maps/expand", handler);
}
