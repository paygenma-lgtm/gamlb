/** Плейсхолдер загрузки. Не сообщает ничего скринридеру — статус даёт родитель через aria-busy. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-white/10 ${className}`} aria-hidden="true" />;
}

/** Скелет канваса: несколько «карточек» в два ряда. */
export function TreeSkeleton() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-8" aria-busy="true" aria-live="polite">
      <div className="flex gap-4">
        <Skeleton className="h-24 w-[200px]" />
        <Skeleton className="h-24 w-[200px]" />
      </div>
      <div className="flex gap-4">
        <Skeleton className="h-24 w-[200px]" />
        <Skeleton className="h-24 w-[200px]" />
        <Skeleton className="h-24 w-[200px]" />
      </div>
      <span className="sr-only">Древо загружается</span>
    </div>
  );
}
