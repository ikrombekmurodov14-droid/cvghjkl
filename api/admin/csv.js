import { olArizalar } from "../../db.js";
import { buildCsvContent, checkAdminAuth, getQueryParams, sendJson } from "../../lib/admin-utils.js";

export default async function handler(req, res) {
  if (!checkAdminAuth(req, res)) return;

  if (req.method !== "GET") {
    return sendJson(res, 405, { ok: false, error: "Faqat GET so‘rovi qabul qilinadi." });
  }

  try {
    const { q, holat } = getQueryParams(req);
    const { rows } = await olArizalar({ q, holat });
    const csvContent = buildCsvContent(rows);
    res.writeHead(200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="arizalar.csv"',
    });
    res.end(csvContent);
  } catch (err) {
    console.error("CSV yaratishda xatolik:", err);
    return sendJson(res, 500, { ok: false, error: "CSV yaratishda xatolik yuz berdi." });
  }
}
