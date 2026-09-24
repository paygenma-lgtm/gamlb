import { apiFetch, apiUpload } from '@/shared/api/client';

/** Документ в том виде, в каком его возвращает загрузка. */
interface DocumentDto {
  readonly id: string;
}

/**
 * POST /api/trees/:treeId/documents — загружает файл и привязывает его к человеку.
 *
 * Поля те же, что у старого виджета на главной: `file` и `personId`. Документ
 * при этом ещё не становится портретом — за это отвечает отдельный вызов,
 * как и на сервере.
 */
export async function uploadDocument(treeId: string, personId: string, file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  form.append('personId', personId);
  const body = await apiUpload<{ document: DocumentDto }>(`/trees/${treeId}/documents`, form);
  return body.document.id;
}

/**
 * PATCH /api/trees/:treeId/people/:personId/avatar — делает документ портретом.
 *
 * Кадрирование задаётся тремя числами: сдвиг по двум осям в процентах и
 * увеличение. Здесь ставятся значения по умолчанию — снимок по центру без
 * увеличения; отдельного кадрировщика на этом экране пока нет.
 */
export async function setAvatar(treeId: string, personId: string, documentId: string): Promise<void> {
  await apiFetch(`/trees/${treeId}/people/${personId}/avatar`, {
    method: 'PATCH',
    body: { documentId, offsetX: 50, offsetY: 50, scale: 100 }
  });
}
