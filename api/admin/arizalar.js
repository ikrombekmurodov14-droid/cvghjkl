import { olArizalar } from "../../db.js";
import { checkAdminAuth, getQueryParams, sendJson } from "../../lib/admin-utils.js";

export default async function handler(req, res) {
  if (!checkAdminAuth(req, res)) return;

  if (req.method !== "GET") {
    return sendJson(res, 405, { ok: false, error: "Faqat GET so‘rovi qabul qilinadi." });
  }

  try {
    const { q, holat } = getQueryParams(req);
    const data = await olArizalar({ q, holat });
    return sendJson(res, 200, { ok: true, ...data });
  } catch (err) {
    console.error("Arizalarni olishda xatolik:", err);
    return sendJson(res, 500, { ok: false, error: "Ma’lumotlarni olishda xatolik yuz berdi." });
  }
}
