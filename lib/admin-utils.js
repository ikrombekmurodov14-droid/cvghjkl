import crypto from "node:crypto";

export function sendJson(res, statusCode, payload) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    return res.status(statusCode).json(payload);
  }
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function safeEqualText(a, b) {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function checkAdminAuth(req, res) {
  const adminParol = process.env.ADMIN_PAROL;
  if (!adminParol) {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Serverda ADMIN_PAROL sozlanmagan.");
    return false;
  }

  const authHeader = req.headers.authorization || "";
  if (authHeader.startsWith("Basic ")) {
    const decoded = Buffer.from(authHeader.slice(6), "base64").toString("utf8");
    const colonIdx = decoded.indexOf(":");
    if (colonIdx !== -1) {
      const user = decoded.slice(0, colonIdx);
      const pass = decoded.slice(colonIdx + 1);
      if (safeEqualText(user, "admin") && safeEqualText(pass, adminParol)) {
        return true;
      }
    }
  }

  res.writeHead(401, {
    "WWW-Authenticate": 'Basic realm="Balans Plus Admin", charset="UTF-8"',
    "Content-Type": "text/plain; charset=utf-8",
  });
  res.end("Kirish taqiqlangan. Login va parol talab qilinadi.");
  return false;
}

export async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") {
    return req.body;
  }
  if (typeof req.body === "string") {
    return JSON.parse(req.body || "{}");
  }

  return new Promise((resolve, reject) => {
    let raw = "";
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 16 * 1024) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      raw += chunk.toString("utf8");
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });
    req.on("error", reject);
  });
}

export function getQueryParams(req) {
  const reqUrl = new URL(req.url || "/", "http://localhost");
  return {
    q: reqUrl.searchParams.get("q") || "",
    holat: reqUrl.searchParams.get("holat") || "",
  };
}

function escapeCsvCell(value) {
  const str = String(value ?? "");
  return `"${str.replace(/"/g, '""')}"`;
}

export function buildCsvContent(rows) {
  const header = ["ID", "Ism", "Telefon", "Xizmat", "Izoh", "Holat", "Yaratilgan"];
  const lines = [
    header.map(escapeCsvCell).join(","),
    ...rows.map((r) =>
      [r.id, r.ism, r.telefon, r.xizmat, r.izoh, r.holat, r.yaratilgan]
        .map(escapeCsvCell)
        .join(",")
    ),
  ];
  return "\uFEFF" + lines.join("\r\n");
}
