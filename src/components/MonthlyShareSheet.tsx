"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "@/components/Icon";
import { canvasToJpegBlob, jpegsToA4Pdf, canvasToJpeg, saveBlob } from "@/lib/posterPdf";
import { loadFirstPhoto, photoUrlsOf } from "@/lib/photoPick";
import { SwitchItem, SwitchPoster, drawSwitchPages } from "@/lib/switchPoster";
import {
  MonthEntry,
  SwitchGroups,
  endBadge,
  endPlanText,
  startBadge,
  ymLabel,
} from "@/lib/monthly";
import { btn, muted } from "@/lib/ui";

/* ------------------------------------------------------------------ *
 * 商品切り替えのお知らせ（全店舗スタッフ向け・A4たて）
 *
 * 2026年12月19日、松尾さんの見本（12月商品切り替えのお知らせ）に合わせて作り直した。
 * それまでは「次の2か月の新商品」を文字で並べるだけだった。
 *
 * 1枚で「何が終わって・何が続いて・何が始まるか」が分かる紙にして、
 * **PDFでも画像でも保存できる**ようにしてある（画像はLINEにそのまま貼れる）。
 *
 * **社内の準備状況・担当・原価・仕入・内部メモ・価格は入れない。**
 * ここから自動で送信することはしない（送るのは人が決める）。
 * ------------------------------------------------------------------ */

/**
 * 写真。**販売予定表とまったく同じ順で探す**（photoPick.ts）。
 * ① この端末に覚えた写真 → ② アプリに保存してある画像 → ③ 置き場所から直接。
 * ドライブのリンクをそのまま読むと、絵にできず「画像を読み込めません」になるため、
 * 保存してある画像を先に見るのが大事。
 */
async function itemOf(
  e: MonthEntry,
  badge: string,
  plan?: { label: string; value: string }
): Promise<SwitchItem> {
  const picked = await loadFirstPhoto(photoUrlsOf(e));
  return {
    name: e.product.name,
    badge,
    planLabel: plan?.label,
    planValue: plan?.value,
    photo: picked ? picked.st : null,
  };
}

/** LINE などにそのまま貼れる文字。紙と同じ中身を、同じ順で並べる */
export function switchText(g: SwitchGroups): string {
  const lines: string[] = [
    `【Age.3】${g.month}月 商品切り替えのお知らせ`,
    `（全店舗スタッフ向け／${ymLabel(g.prevYear, g.prevMonth)}）`,
  ];
  const push = (title: string, items: MonthEntry[], label: (e: MonthEntry) => string) => {
    lines.push("");
    lines.push(`■ ${title}（${items.length}件）`);
    if (items.length === 0) {
      lines.push("　なし");
      return;
    }
    for (const e of items) lines.push(`・${e.product.name}　${label(e)}`);
  };
  push(`${g.prevMonth}月末で販売終了`, g.ended, (e) => endBadge(e, g.prevYear, g.prevMonth));
  push(`${g.month}月も継続販売`, g.continued, () => `${g.month}月も販売`);
  push(`${g.month}月から販売開始`, g.started, (e) => `${startBadge(e)}／${endPlanText(e).value}`);
  lines.push("");
  lines.push("※販売期間は変更になる場合があります。");
  lines.push("各店舗、商品の切り替え準備をお願いします。");
  return lines.join("\n");
}

export default function MonthlyShareSheet({
  groups,
  onClose,
}: {
  groups: SwitchGroups;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [pages, setPages] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const text = useMemo(() => switchText(groups), [groups]);
  /* 同じ紙を2回描かないよう、作った中身を覚えておく */
  const made = useRef(false);

  const build = useCallback(async (): Promise<SwitchPoster> => {
    const end = await Promise.all(
      groups.ended.map((e) => itemOf(e, endBadge(e, groups.prevYear, groups.prevMonth)))
    );
    const keep = await Promise.all(
      groups.continued.map((e) => itemOf(e, `${groups.month}月も販売`))
    );
    const nw = await Promise.all(
      groups.started.map((e) => itemOf(e, startBadge(e), endPlanText(e)))
    );
    return {
      issued: ymLabel(groups.prevYear, groups.prevMonth),
      monthLabel: `${groups.month}月`,
      lead: `${groups.prevMonth}月末で終了する商品と、${groups.month}月の継続・新商品をまとめました。`,
      endTitle: `${groups.prevMonth}月末で販売終了`,
      keepTitle: `${groups.month}月も継続販売`,
      newTitle: `${groups.month}月から販売開始`,
      end,
      keep,
      new: nw,
    };
  }, [groups]);

  /* 開いたらすぐ、できあがりを見せる（押す回数を減らす） */
  useEffect(() => {
    if (made.current) return;
    made.current = true;
    let alive = true;
    (async () => {
      setBusy(true);
      try {
        const canvases = await drawSwitchPages(await build(), 120);
        if (alive) setPages(canvases.map((c) => c.toDataURL("image/jpeg", 0.9)));
      } catch (e) {
        if (alive) setErr(e instanceof Error ? e.message : "お知らせを作れませんでした");
      } finally {
        if (alive) setBusy(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [build]);

  useEffect(() => {
    document.body.classList.add("share-open");
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.classList.remove("share-open");
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const fileBase = `Age3_${groups.month}月商品切り替え`;

  const savePdf = async () => {
    setBusy(true);
    setErr(null);
    try {
      const canvases = await drawSwitchPages(await build(), 200);
      const jpegs = await Promise.all(
        canvases.map(async (c) => ({
          jpeg: await canvasToJpeg(c, 0.92),
          wpx: c.width,
          hpx: c.height,
        }))
      );
      saveBlob(jpegsToA4Pdf(jpegs, false), `${fileBase}.pdf`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "PDFを作れませんでした");
    } finally {
      setBusy(false);
    }
  };

  /* 画像は1ページ＝1枚。続けて保存すると端末が止めることがあるので少し間をあける */
  const saveImages = async () => {
    setBusy(true);
    setErr(null);
    try {
      const canvases = await drawSwitchPages(await build(), 200);
      for (let i = 0; i < canvases.length; i++) {
        const blob = await canvasToJpegBlob(canvases[i], 0.92);
        const no = canvases.length > 1 ? `_${i + 1}` : "";
        saveBlob(blob, `${fileBase}${no}.jpg`);
        if (i < canvases.length - 1) await new Promise((r) => window.setTimeout(r, 400));
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "画像を作れませんでした");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("下の文字をコピーしてください", text);
    }
  };

  const empty =
    groups.ended.length === 0 && groups.continued.length === 0 && groups.started.length === 0;

  /* 刷るときに後ろの画面を消すため、画面のいちばん外側に出す（globals.css の body.share-open） */
  return createPortal(
    <div className="share-sheet fixed inset-0 z-50 overflow-auto bg-stone-200 p-4 sm:p-6">
      <div className="mx-auto mb-4 flex max-w-[640px] flex-wrap items-center gap-2 print:hidden">
        <button type="button" onClick={onClose} className={btn("secondary")}>
          <Icon name="close" className="h-4 w-4" />
          閉じる
        </button>
        <button type="button" onClick={copy} className={btn("secondary")}>
          {copied ? "コピーしました" : "文字をコピー"}
        </button>
        <button
          type="button"
          onClick={saveImages}
          className={btn("secondary")}
          disabled={busy || empty}
        >
          画像で保存
        </button>
        <button
          type="button"
          onClick={savePdf}
          className={btn("primary", "ml-auto")}
          disabled={busy || empty}
        >
          {busy ? "作成中…" : "PDFを保存"}
        </button>
      </div>

      <p className={`mx-auto mb-3 max-w-[640px] ${muted} print:hidden`}>
        全店舗スタッフへの共有用です。価格・担当・原価・仕入・社内の準備状況は入っていません。
        送信はこの画面では行いません。内容を確かめてから、ご自身で共有してください。
        LINEに貼るときは「画像で保存」が早いです。
      </p>

      {err && (
        <p className="mx-auto mb-3 max-w-[640px] text-sm font-medium text-red-600 print:hidden">
          {err}
        </p>
      )}

      {empty && (
        <p className="mx-auto mb-3 max-w-[640px] rounded-xl bg-white p-4 text-sm text-stone-600">
          {ymLabel(groups.year, groups.month)}に切り替わる商品は登録されていません。
          販売スケジュールで月を選び直してください。
        </p>
      )}

      <div className="mx-auto max-w-[640px] space-y-4">
        {busy && !pages && (
          <p className="rounded-xl bg-white p-4 text-sm text-stone-600">お知らせを作っています…</p>
        )}
        {pages?.map((p, i) => (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            key={i}
            src={p}
            alt={`商品切り替えのお知らせ ${i + 1}ページ目`}
            className="w-full rounded-lg bg-white shadow-lg ring-1 ring-stone-300 print:rounded-none print:shadow-none print:ring-0"
          />
        ))}
      </div>
    </div>,
    document.body
  );
}
