export function ShowMore({
  shown,
  total,
  onMore,
}: {
  shown: number;
  total: number;
  onMore: () => void;
}) {
  if (total === 0) return null;
  return (
    <div className="flex items-center justify-center gap-3 text-xs text-slate-400">
      <span>
        Đang hiện {Math.min(shown, total)} / {total}
      </span>
      {shown < total && (
        <button
          onClick={onMore}
          className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 font-semibold text-white"
        >
          Xem thêm
        </button>
      )}
    </div>
  );
}
