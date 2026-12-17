import { yangilaHolat, ochirAriza } from "../../../db.js";
import { checkAdminAuth, readJsonBody, sendJson } from "../../../lib/admin-utils.js";

function extractId(req) {
  if (req.query?.id) {
    return Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  }
  const reqUrl = new URL(req.url || "/", "http://localhost");
  const match = reqUrl.pathname.match(/\/api\/admin\/arizalar\/(\d+)$/);
  return match ? match[1] : "";
}

export default async function handler(req, res) {
  if (!checkAdminAuth(req, res)) return;

  const id = extractId(req);

  if (req.method === "PATCH") {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { ok: false, error: "Noto‘g‘ri JSON ma’lumot." });
    }
    const result = await yangilaHolat(id, body.holat);
    if (!result.ok) {
      return sendJson(res, result.notFound ? 404 : 400, { ok: false, error: result.error });
    }
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === "DELETE") {
    const result = await ochirAriza(id);
    if (!result.ok) {
      return sendJson(res, result.notFound ? 404 : 400, { ok: false, error: result.error });
    }
    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 405, { ok: false, error: "Faqat PATCH yoki DELETE qabul qilinadi." });
}
