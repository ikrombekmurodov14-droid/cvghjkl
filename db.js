import path from "node:path";
import { fileURLToPath } from "node:url";
import { get, put, BlobPreconditionFailedError } from "@vercel/blob";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPath = path.join(__dirname, "arizalar.db");

const BLOB_PATH = "arizalar.json";
const MAX_BLOB_RETRIES = 10;
const ALLOWED_HOLATLAR = new Set(["yangi", "jarayonda", "mijoz", "rad"]);

function isBlobMode() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

function formatDateTime(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

function computeCounts(items) {
  const counts = { jami: 0, yangi: 0, jarayonda: 0, mijoz: 0, rad: 0 };
  for (const item of items) {
    counts.jami += 1;
    if (Object.hasOwn(counts, item.holat)) {
      counts[item.holat] += 1;
    }
  }
  return counts;
}

// --- Vercel Blob storage ---

async function readBlobStore() {
  const result = await get(BLOB_PATH, { access: "private", useCache: false });
  if (!result) {
    return { data: { nextId: 1, items: [] }, etag: null };
  }
  const text = await new Response(result.stream).text();
  const parsed = text ? JSON.parse(text) : { nextId: 1, items: [] };
  return {
    data: {
      nextId: Number(parsed.nextId) || 1,
      items: Array.isArray(parsed.items) ? parsed.items : [],
    },
    etag: result.blob?.etag || result.headers?.get("etag") || null,
  };
}

async function mutateBlobStore(mutator) {
  for (let attempt = 0; attempt < MAX_BLOB_RETRIES; attempt += 1) {
    const { data, etag } = await readBlobStore();
    const outcome = mutator(data);
    if (outcome?.abort) {
      return outcome.result;
    }

    const putOptions = {
      access: "private",
      contentType: "application/json",
      addRandomSuffix: false,
    };
    if (etag) {
      putOptions.ifMatch = etag;
    } else {
      putOptions.allowOverwrite = false;
    }

    try {
      await put(BLOB_PATH, JSON.stringify(data), putOptions);
      return outcome?.result;
    } catch (err) {
      if (err instanceof BlobPreconditionFailedError && attempt < MAX_BLOB_RETRIES - 1) {
        const delayMs = 30 + Math.floor(Math.random() * 120);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw err;
    }
  }
  throw new Error("Blob yozishda urinishlar soni tugadi.");
}

// --- Local SQLite storage (dynamic import) ---

let localStorePromise = null;

async function getLocalStore() {
  if (!localStorePromise) {
    localStorePromise = (async () => {
      const { DatabaseSync } = await import("node:sqlite");
      const db = new DatabaseSync(dbPath);
      db.exec(`
        CREATE TABLE IF NOT EXISTS arizalar (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          ism TEXT NOT NULL,
          telefon TEXT NOT NULL,
          xizmat TEXT NOT NULL,
          izoh TEXT NOT NULL DEFAULT '',
          holat TEXT NOT NULL DEFAULT 'yangi',
          yaratilgan TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
        )
      `);
      return {
        db,
        insertStmt: db.prepare(
          "INSERT INTO arizalar (ism, telefon, xizmat, izoh) VALUES (?, ?, ?, ?)"
        ),
        countStmt: db.prepare(
          "SELECT holat, COUNT(*) AS soni FROM arizalar GROUP BY holat"
        ),
        updateStmt: db.prepare("UPDATE arizalar SET holat = ? WHERE id = ?"),
        deleteStmt: db.prepare("DELETE FROM arizalar WHERE id = ?"),
      };
    })();
  }
  return localStorePromise;
}

// --- Exported async API ---

export async function saqlaAriza({ ism, telefon, xizmat, izoh = "" }) {
  if (isBlobMode()) {
    return mutateBlobStore((data) => {
      const id = data.nextId;
      data.nextId += 1;
      data.items.push({
        id,
        ism,
        telefon,
        xizmat,
        izoh,
        holat: "yangi",
        yaratilgan: formatDateTime(),
      });
      return { result: { id } };
    });
  }

  const { insertStmt } = await getLocalStore();
  const result = insertStmt.run(ism, telefon, xizmat, izoh);
  return { id: Number(result.lastInsertRowid) };
}

export async function olArizalar({ q = "", holat = "" } = {}) {
  const cleanHolat = typeof holat === "string" ? holat.trim() : "";
  const cleanQ = typeof q === "string" ? q.trim().toLowerCase() : "";

  if (isBlobMode()) {
    const { data } = await readBlobStore();
    const counts = computeCounts(data.items);
    const filtered = data.items
      .filter((item) => {
        if (cleanHolat && ALLOWED_HOLATLAR.has(cleanHolat) && item.holat !== cleanHolat) {
          return false;
        }
        if (cleanQ) {
          const hay = `${item.ism || ""} ${item.telefon || ""} ${item.xizmat || ""} ${item.izoh || ""}`.toLowerCase();
          if (!hay.includes(cleanQ)) return false;
        }
        return true;
      })
      .sort((a, b) => b.id - a.id);
    return { rows: filtered, counts };
  }

  const { db, countStmt } = await getLocalStore();
  const conditions = [];
  const params = [];

  if (cleanHolat && ALLOWED_HOLATLAR.has(cleanHolat)) {
    conditions.push("holat = ?");
    params.push(cleanHolat);
  }
  if (cleanQ) {
    const pattern = `%${cleanQ}%`;
    conditions.push("(ism LIKE ? OR telefon LIKE ? OR xizmat LIKE ? OR izoh LIKE ?)");
    params.push(pattern, pattern, pattern, pattern);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const sql = `SELECT id, ism, telefon, xizmat, izoh, holat, yaratilgan FROM arizalar ${whereClause} ORDER BY id DESC`;
  const rows = db.prepare(sql).all(...params);

  const counts = { jami: 0, yangi: 0, jarayonda: 0, mijoz: 0, rad: 0 };
  for (const row of countStmt.all()) {
    const count = Number(row.soni) || 0;
    counts.jami += count;
    if (Object.hasOwn(counts, row.holat)) {
      counts[row.holat] = count;
    }
  }

  return { rows, counts };
}

export async function yangilaHolat(id, holat) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) {
    return { ok: false, error: "Noto‘g‘ri ariza ID." };
  }
  if (!ALLOWED_HOLATLAR.has(holat)) {
    return { ok: false, error: "Noto‘g‘ri holat qiymati." };
  }

  if (isBlobMode()) {
    return mutateBlobStore((data) => {
      const target = data.items.find((item) => item.id === numId);
      if (!target) {
        return { abort: true, result: { ok: false, notFound: true, error: "Ariza topilmadi." } };
      }
      target.holat = holat;
      return { result: { ok: true } };
    });
  }

  const { updateStmt } = await getLocalStore();
  const result = updateStmt.run(holat, numId);
  if (result.changes === 0) {
    return { ok: false, notFound: true, error: "Ariza topilmadi." };
  }
  return { ok: true };
}

export async function ochirAriza(id) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) {
    return { ok: false, error: "Noto‘g‘ri ariza ID." };
  }

  if (isBlobMode()) {
    return mutateBlobStore((data) => {
      const idx = data.items.findIndex((item) => item.id === numId);
      if (idx === -1) {
        return { abort: true, result: { ok: false, notFound: true, error: "Ariza topilmadi." } };
      }
      data.items.splice(idx, 1);
      return { result: { ok: true } };
    });
  }

  const { deleteStmt } = await getLocalStore();
  const result = deleteStmt.run(numId);
  if (result.changes === 0) {
    return { ok: false, notFound: true, error: "Ariza topilmadi." };
  }
  return { ok: true };
}
