import { useEffect, useRef, useState } from "react";
import { LuChevronLeft, LuChevronRight, LuClapperboard, LuX } from "react-icons/lu";
import type { Renderer, Scene } from "./overlay";
import { paintTitle } from "./replay";
import s from "./studio.module.css";

export function TitlePreview({ scene, renderer, pause }: { scene: Scene; renderer: Renderer; pause: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState<number | null>(null);
  const { tr, replay } = scene;
  const total = replay?.pages.length ?? 0;
  useEffect(() => {
    if (page === null || !canvas.current || !total) return;
    paintTitle(canvas.current.getContext("2d")!, scene, renderer, Math.min(total - 1, page));
  }, [page, renderer, scene, total]);
  const title = tr("打乱片头", "Scramble intro");
  return (
    <>
      <button
        className={s.previewTitle}
        onClick={() => {
          pause();
          setPage(0);
          dialog.current?.showModal();
        }}
      >
        <LuClapperboard aria-hidden /> {tr("预览片头", "Preview intro")}
      </button>
      <dialog className={s.titleDialog} ref={dialog} aria-label={title} onClose={() => setPage(null)}>
        <div className={s.row}>
          <strong>{title}</strong>
          {total > 1 && page !== null && (
            <>
              <button title={tr("上一页", "Previous page")} disabled={!page} onClick={() => setPage(page - 1)}>
                <LuChevronLeft />
              </button>
              {page + 1} / {total}
              <button title={tr("下一页", "Next page")} disabled={page >= total - 1} onClick={() => setPage(page + 1)}>
                <LuChevronRight />
              </button>
            </>
          )}
          <button title={tr("关闭", "Close")} onClick={() => dialog.current?.close()}>
            <LuX />
          </button>
        </div>
        {page !== null && <canvas ref={canvas} aria-label={title} width={scene.width} height={scene.height} />}
      </dialog>
    </>
  );
}
