import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkAdminAuth } from "../lib/admin-utils.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const adminHtmlPath = path.join(__dirname, "..", "admin.html");

export default async function handler(req, res) {
  if (!checkAdminAuth(req, res)) return;

  if (req.method !== "GET") {
    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Faqat GET so‘rovi qabul qilinadi.");
    return;
  }

  try {
    const html = await fsp.readFile(adminHtmlPath, "utf8");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
  } catch {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("admin.html faylini o‘qishda xatolik.");
  }
}
