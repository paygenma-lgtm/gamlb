/**
 * Общая шапка сайта — обычный скрипт, а не модуль: её читают главная,
 * кабинет и этот экран. Здесь описан только тот её кусок, которым мы
 * пользуемся; объявление нужно, чтобы обращение к глобальному объекту
 * проходило строгую проверку типов.
 */

export interface SiteHeaderUser {
  readonly name?: string;
  readonly email?: string;
  readonly avatar?: string | null;
  readonly role?: string;
  readonly isAdmin?: boolean;
}

export interface SiteHeaderOptions {
  lang?: string;
  user?: SiteHeaderUser | null;
  menu?: unknown;
  activeSection?: string | null;
  showAuthButtons?: boolean;
  translate?: (key: string) => string;
  onNavigate?: (id: string) => void;
  onLangChange?: (code: string) => void;
  onLogout?: () => void;
  onOpenMessages?: () => void;
}

export interface SiteHeaderHandle {
  update: (options: Partial<SiteHeaderOptions>) => void;
  destroy: () => void;
}

declare global {
  interface Window {
    GAMLB_HEADER?: {
      mount: (container: HTMLElement, options: SiteHeaderOptions) => SiteHeaderHandle;
    };
    GAMLB_MENU?: unknown;
  }
}
