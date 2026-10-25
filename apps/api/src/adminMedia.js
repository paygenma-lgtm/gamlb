// Объём документов деревьев для панели администратора (GET /api/admin/overview).
// Считаются только строки таблицы documents; миниатюры, аватары и вложения форума
// сюда не входят. Отдельным запросом: сбой подсчёта не должен обнулять остальные
// счётчики обзора.

// source — объект базы или функция, которая его выдаёт (getDb бросает без DATABASE_URL:
// вызов внутри try, чтобы сбой не превратил весь обзор в ответ 500).
import { generalDocumentSql } from './dnaOwner.js';

export async function readMediaStats(source) {
  try {
    const db = typeof source === 'function' ? source() : source;
    const { rows } = await db.query(
      `select count(*)::int as files, coalesce(sum(size_bytes), 0)::text as bytes from documents d where ${generalDocumentSql('d')}`
    );
    const bytes = Number(rows[0].bytes);
    return { files: rows[0].files, bytes: Number.isSafeInteger(bytes) ? bytes : null };
  } catch (error) {
    console.error('Admin media stats query failed:', error.message);
    return null;
  }
}
