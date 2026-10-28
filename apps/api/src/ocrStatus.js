// Отметка «OCR не удался» только для документа этого дерева, который распознавался
// (статус processing). Прежний update по одному id при отказе проверки дерева
// ставил статус документу чужого дерева и затирал уже готовый результат.
export async function markOcrFailed(db, { treeId, documentId }) {
  try {
    await db.query(
      "update documents set ocr_status='failed' where id=$1 and tree_id=$2 and ocr_status='processing'",
      [documentId, treeId]
    );
  } catch {
    // Отметка статуса не должна заслонять исходную ошибку обработчика.
  }
}
