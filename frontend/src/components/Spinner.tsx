export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div role="status" className="flex flex-col items-center justify-center gap-3 py-16 text-stone-600">
      <span className="size-10 animate-spin rounded-full border-4 border-brand-700 border-t-transparent" aria-hidden />
      <span className="text-lg">{label}</span>
    </div>
  );
}
