// Обработчик задачи типа 'ocr' для очереди jobs.js (этап B1).
// Распознавание текста Tesseract (без внешнего API-ключа), только для изображений: PDF потребовал бы
// предварительного рендеринга страниц в картинки. Раньше это выполнялось прямо в запросе
// POST /trees/:treeId/documents/:documentId/ocr (genealogy.js), теперь — в воркере.
//
// payload задачи: { treeId, documentId }. Документ ищется только в этом дереве и только среди обычных
// (не ДНК) документов: те же условия, что у списка документов.
// Постоянные отказы (нет документа, не изображение) помечаются permanent и не повторяются.
// Исчерпанные попытки: onFailed ставит ocr_status='failed' только у документа этого дерева в статусе processing.

import { getDb } from './db.js';
import { generalDocumentSql } from './dnaOwner.js';
import { markOcrFailed } from './ocrStatus.js';

export const OCR_JOB_TYPE = 'ocr';
export const OCR_LANGUAGES = ['rus', 'deu', 'eng'];

function permanent(code) {
  return Object.assign(new Error(code), { permanent: true });
}

export function createOcrHandler({ database = getDb, loadTesseract = () => import('tesseract.js') } = {}) {
  async function run(job) {
    const { treeId, documentId } = job.payload || {};
    if (!treeId || !documentId) throw permanent('OCR_BAD_PAYLOAD');
    const doc = (
      await database().query(
        'select d.id, d.mime_type, d.storage_path from documents d where d.id=$1 and d.tree_id=$2 and ' + generalDocumentSql('d'),
        [documentId, treeId]
      )
    ).rows[0];
    if (!doc) throw permanent('DOCUMENT_NOT_FOUND');
    if (!String(doc.mime_type || '').startsWith('image/')) throw permanent('OCR_ONLY_FOR_IMAGES');
    await database().query("update documents set ocr_status='processing' where id=$1 and tree_id=$2", [doc.id, treeId]);
    const { createWorker } = await loadTesseract();
    const worker = await createWorker(OCR_LANGUAGES);
    try {
      const { data } = await worker.recognize(doc.storage_path);
      await database().query("update documents set ocr_text=$1, ocr_status='done' where id=$2 and tree_id=$3", [
        data.text,
        doc.id,
        treeId
      ]);
    } finally {
      await worker.terminate();
    }
  }

  async function onFailed(job) {
    const { treeId, documentId } = job.payload || {};
    if (!treeId || !documentId) return;
    await markOcrFailed(database(), { treeId, documentId });
  }

  return { run, onFailed };
}

export const ocrHandler = createOcrHandler();
