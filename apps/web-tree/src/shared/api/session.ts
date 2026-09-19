/**
 * Сессия и выбор дерева для экрана древа.
 *
 * Гостевого доступа в проекте нет (решение владельца 13.09.2026): страница,
 * открытая без действующей сессии, обязана уводить на форму входа, а не
 * показывать пустоту или код ошибки. Форма живёт на главной и открывается
 * там сама, поэтому отдельного адреса у неё нет.
 *
 * Дерево у пользователя одно, и корень в нём — он сам. Поэтому адрес вида
 * `/tree/<uuid>` остаётся возможным (ссылка на конкретное дерево, доступ к
 * чужой ветви), но не обязателен: если его нет, берём первое дерево, которым
 * человек владеет.
 */

import { apiFetch, ApiError } from './client';

/** Пользователь в ответе `GET /api/auth/me`. */
export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

interface AuthMeResponse {
  user: SessionUser;
}

/** Строка ответа `GET /api/trees`: колонки таблицы плюс роль. */
interface TreeDto {
  id: string;
  name: string | null;
  role: string;
  /** Главное лицо, назначенное владельцем; null — ещё не назначено. */
  root_person_id?: string | null;
}

interface TreesResponse {
  trees: TreeDto[];
}

/** Что нужно экрану древа, чтобы начать работу. */
export interface TreeSession {
  user: SessionUser;
  treeId: string;
  treeName: string;
  /** Роль в дереве, как её отдаёт сервер: владельцу доступны доступы. */
  role: string;
  /**
   * Главное лицо дерева (`trees.root_person_id`). От него считается
   * ограничение по поколениям — так же, как в виджете на главной.
   * Пока владелец никого не назначил — null, и экран берёт первого внесённого.
   */
  rootPersonId: string | null;
}

/** Исход загрузки: работаем, уходим на вход или дерева ещё нет. */
export type SessionResult =
  | { kind: 'ready'; session: TreeSession }
  | { kind: 'unauthenticated' }
  | { kind: 'no-tree'; user: SessionUser };

/** Дерево, заданное адресом: `/tree/<uuid>` или `/app/tree/<uuid>`. */
export function readTreeIdFromLocation(pathname: string): string | null {
  const match = pathname.match(/\/tree\/([0-9a-f-]{36})/i);
  return match && match[1] ? match[1] : null;
}

/**
 * Выбирает дерево из списка: сначала то, что названо в адресе, иначе первое
 * собственное, иначе первое доступное вообще (просмотр чужой ветви).
 */
export function pickTree(trees: readonly TreeDto[], wantedId: string | null): TreeDto | null {
  if (wantedId !== null) {
    const wanted = trees.find((tree) => tree.id === wantedId);
    if (wanted) return wanted;
  }
  const own = trees.find((tree) => tree.role === 'owner');
  if (own) return own;
  return trees[0] ?? null;
}

/** 401 и 403 означают «сессии нет или она больше не действует». */
function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}

/**
 * Загружает пользователя и его дерево. Сетевые сбои наружу не глотаются:
 * они всплывают исключением, и ErrorBoundary покажет их человеку.
 */
export async function loadSession(pathname: string): Promise<SessionResult> {
  let me: AuthMeResponse;
  try {
    me = await apiFetch<AuthMeResponse>('/auth/me');
  } catch (error) {
    if (isUnauthenticated(error)) return { kind: 'unauthenticated' };
    throw error;
  }

  let trees: TreesResponse;
  try {
    trees = await apiFetch<TreesResponse>('/trees');
  } catch (error) {
    if (isUnauthenticated(error)) return { kind: 'unauthenticated' };
    throw error;
  }

  const tree = pickTree(trees.trees, readTreeIdFromLocation(pathname));
  if (tree === null) return { kind: 'no-tree', user: me.user };

  return {
    kind: 'ready',
    session: {
      user: me.user,
      treeId: tree.id,
      treeName: tree.name ?? '',
      role: tree.role,
      rootPersonId: tree.root_person_id ?? null
    }
  };
}

/** Уводит на форму входа. `replace`, чтобы «назад» не возвращал сюда же. */
export function goToLogin(): void {
  window.location.replace('/');
}

/** Уводит в кабинет — туда, где дерево создаётся. */
export function goToCabinet(): void {
  window.location.replace('/app');
}
