/* ------------------------------------------------------------------ *
 * 商品切り替えのお知らせ（A4たて1枚・全店舗スタッフ向け）
 *
 * 「来月、何が終わって・何が続いて・何が始まるか」を1枚で見せる紙。
 * 2026年12月19日、松尾さんから見本（12月商品切り替えのお知らせ）をもらって作った。
 *
 * 決めごと
 * - **価格・担当・原価・仕入・社内の準備状況は載せない。**渡す値に入れていない。
 * - 載せるのは 写真・商品名・終わる日／始まる日・販売期間の見込み だけ。
 * - 文字はすべて日本語。店舗スタッフが読む紙なので英語は添えない。
 * - 入りきらないときは紙を増やす（小さくして詰め込まない）。
 *
 * 絵の作り方・色・書体は posterPdf.ts と同じものを使う。
 * ------------------------------------------------------------------ */

import {
  A4_H,
  A4_W,
  PAPER_H,
  PAPER_W,
  PAPER_X,
  PAPER_Y,
  PhotoState,
  T,
  drawLogoInto,
  roundRectPath,
  setPosterFont,
  wrapText,
} from "./posterPdf";

/** 3つの区分 */
export type SwitchKind = "end" | "keep" | "new";

export interface SwitchItem {
  name: string;
  /** 写真の上に出す印。「11/30まで」「12月も販売」「12/1 START」 */
  badge: string;
  /** 新商品だけ。「販売期間」＋「2月末まで販売」 */
  planLabel?: string;
  planValue?: string;
  photo: PhotoState | null;
}

export interface SwitchPoster {
  /** 「2026年11月」。紙を配る月 */
  issued: string;
  /** 「12月」。切り替える月 */
  monthLabel: string;
  /** 「11月末で終了する商品と、12月の継続・新商品をまとめました。」 */
  lead: string;
  endTitle: string;
  keepTitle: string;
  newTitle: string;
  end: SwitchItem[];
  keep: SwitchItem[];
  new: SwitchItem[];
}

/* 色。区分がひと目で分かるよう、3つだけ色を分ける */
const C_END = "#b3261e"; // 終了＝赤
const C_KEEP = "#2f6b3a"; // 継続＝緑
const C_NEW = T.amber700; // 新＝アクセント
const INK = T.stone900;
const SUB = T.stone500;
const FAINT = T.stone400;

const GAP = 14;
/** 上の段は3列。見本と同じ（終了2件＋継続1件がちょうど1行に並ぶ） */
const COLS = 3;
const HEAD_H = 150;
const FOOT_H = 64;

function colWidth(): number {
  return (PAPER_W - GAP * (COLS - 1)) / COLS;
}

/** 写真を枠に収めて描く（切り取らない。パッケージの文字が欠けないように） */
function drawPhoto(
  ctx: CanvasRenderingContext2D,
  photo: PhotoState | null,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.save();
  roundRectPath(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.fillStyle = T.stone50;
  ctx.fillRect(x, y, w, h);
  if (photo?.readable && photo.img) {
    const nw = photo.img.naturalWidth || 1;
    const nh = photo.img.naturalHeight || 1;
    const k = Math.min((w - 6) / nw, (h - 6) / nh);
    ctx.drawImage(photo.img, x + (w - nw * k) / 2, y + (h - nh * k) / 2, nw * k, nh * k);
  } else {
    setPosterFont(ctx, 12, "400");
    ctx.fillStyle = FAINT;
    ctx.textAlign = "center";
    ctx.fillText(photo ? "画像を読み込めません" : "画像未登録", x + w / 2, y + h / 2);
    ctx.textAlign = "left";
  }
  ctx.restore();
}

/** 写真の上にのせる小さな印 */
function drawOverlayBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  bg: string
) {
  const size = 12;
  setPosterFont(ctx, size, "700");
  const w = ctx.measureText(text).width + 16;
  const h = size + 11;
  ctx.fillStyle = bg;
  roundRectPath(ctx, x, y, w, h, 5);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.fillText(text, x + 8, y + h / 2 + size * 0.36);
  return { w, h };
}

/** 区分の見出し。色の付いた丸い印＋太い見出し */
function drawSectionHead(
  ctx: CanvasRenderingContext2D,
  mark: string,
  title: string,
  x: number,
  y: number,
  color: string
): number {
  const size = 12;
  setPosterFont(ctx, size, "700");
  const bw = ctx.measureText(mark).width + 18;
  const bh = size + 11;
  ctx.fillStyle = color;
  roundRectPath(ctx, x, y, bw, bh, 4);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.fillText(mark, x + 9, y + bh / 2 + size * 0.36);

  setPosterFont(ctx, 16, "700");
  ctx.fillStyle = INK;
  ctx.fillText(title, x + bw + 10, y + bh / 2 + 16 * 0.36);
  return bh;
}

/** 終了・継続の小さいカード。写真＋その下に商品名 */
function drawSmallCard(
  ctx: CanvasRenderingContext2D,
  it: SwitchItem,
  x: number,
  y: number,
  w: number,
  badgeColor: string
): number {
  const photoH = Math.round(w * 1.16);
  const nameH = 52;
  const h = photoH + nameH;

  ctx.fillStyle = "#ffffff";
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = T.line;
  ctx.lineWidth = 1;
  roundRectPath(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 10);
  ctx.stroke();

  drawPhoto(ctx, it.photo, x, y, w, photoH, 10);
  if (it.badge) drawOverlayBadge(ctx, it.badge, x + 8, y + 8, badgeColor);

  setPosterFont(ctx, 15, "700");
  ctx.fillStyle = INK;
  const lines = wrapText(ctx, it.name, w - 20).slice(0, 2);
  let ty = y + photoH + 10;
  for (const ln of lines) {
    ty += 15 * 1.35;
    ctx.fillText(ln, x + 10, ty - 15 * 0.35);
  }
  return h;
}

/** 新商品の広いカード。写真が左、右に発売日・商品名・販売期間 */
function drawWideCard(
  ctx: CanvasRenderingContext2D,
  it: SwitchItem,
  x: number,
  y: number,
  w: number,
  h: number
) {
  ctx.fillStyle = T.stone50;
  roundRectPath(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = T.line;
  ctx.lineWidth = 1;
  roundRectPath(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 12);
  ctx.stroke();

  const pad = 10;
  const pw = Math.round(w * 0.42);
  drawPhoto(ctx, it.photo, x + pad, y + pad, pw - pad, h - pad * 2, 8);

  const tx = x + pw + 8;
  const tw = w - (pw + 8) - 14;
  let ty = y + pad + 4;

  if (it.badge) {
    const b = drawOverlayBadge(ctx, it.badge, tx, ty, INK);
    ty += b.h + 10;
  }

  setPosterFont(ctx, 19, "700");
  ctx.fillStyle = INK;
  const lines = wrapText(ctx, it.name, tw).slice(0, 3);
  for (const ln of lines) {
    ty += 19 * 1.3;
    ctx.fillText(ln, tx, ty - 19 * 0.3);
  }

  if (it.planValue) {
    const by = y + h - pad - 44;
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = T.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tx, by);
    ctx.lineTo(tx + tw, by);
    ctx.stroke();
    ctx.restore();

    setPosterFont(ctx, 11, "600");
    ctx.fillStyle = SUB;
    ctx.fillText(it.planLabel ?? "販売期間", tx, by + 16);
    /* 入りきらないときは、切らずに少し小さくする */
    let vs = 15;
    ctx.fillStyle = C_NEW;
    for (const size of [15, 14, 13, 12, 11]) {
      vs = size;
      setPosterFont(ctx, size, "700");
      if (ctx.measureText(it.planValue).width <= tw) break;
    }
    ctx.fillText(it.planValue, tx, by + 22 + vs);
  }
}

/* ------------------------------ 紙の組み立て ------------------------------ *
 * 件数は月によってまるで違う（新商品5件・継続10件ということもある）。
 * **入りきらないときは小さくせず、紙を増やす。**
 * 下の `planPages` が、1枚に入る分だけを数えて区切る。
 * ------------------------------------------------------------------ */

/** 1枚に置く中身。1行ぶんずつ */
type Row =
  /** side …「終了」と「継続」を横に並べる段。上からの高さを揃えて置く */
  | { t: "head"; mark: string; title: string; color: string; x: number; side?: boolean }
  | { t: "small"; items: SwitchItem[]; color: string; x: number; side?: boolean }
  | { t: "wide"; items: SwitchItem[] };

interface Page {
  rows: Row[];
}

const smallCardH = (w: number) => Math.round(w * 1.16) + 52;
const HEAD_ROW_H = 26;

/** 中身を紙ごとに区切る */
function planPages(d: SwitchPoster): Page[] {
  const cw = colWidth();
  const room = PAPER_H - HEAD_H - FOOT_H;
  const pages: Page[] = [];
  let rows: Row[] = [];
  let used = 0;

  const flush = () => {
    if (rows.length) pages.push({ rows });
    rows = [];
    used = 0;
  };
  const fits = (h: number) => used + h <= room;

  /* 見本と同じ並び：終了と継続が合わせて3件までなら、1枚目に横に並べる */
  const sideBySide = d.end.length > 0 && d.keep.length > 0 && d.end.length + d.keep.length <= COLS;
  if (sideBySide) {
    const keepX = d.end.length * (cw + GAP);
    rows.push({ t: "head", mark: "販売終了", title: d.endTitle, color: C_END, x: 0, side: true });
    rows.push({ t: "head", mark: "継続", title: d.keepTitle, color: C_KEEP, x: keepX, side: true });
    rows.push({ t: "small", items: d.end, color: C_END, x: 0, side: true });
    rows.push({ t: "small", items: d.keep, color: C_KEEP, x: keepX, side: true });
    used = HEAD_ROW_H + smallCardH(cw) + 22;
  }

  /* 横に並べられなかった区分は、上から順に積む */
  const stack = (items: SwitchItem[], mark: string, title: string, color: string) => {
    if (items.length === 0) return;
    let first = true;
    for (let i = 0; i < items.length; i += COLS) {
      const chunk = items.slice(i, i + COLS);
      const need = (first ? HEAD_ROW_H : 0) + smallCardH(cw) + 14;
      if (!fits(need)) flush();
      if (first || rows.length === 0) {
        rows.push({
          t: "head",
          mark,
          title: first ? title : `${title}（つづき）`,
          color,
          x: 0,
        });
        used += HEAD_ROW_H;
        first = false;
      }
      rows.push({ t: "small", items: chunk, color, x: 0 });
      used += smallCardH(cw) + 14;
    }
    used += 8;
  };

  if (!sideBySide) {
    stack(d.end, "販売終了", d.endTitle, C_END);
    stack(d.keep, "継続", d.keepTitle, C_KEEP);
  }

  /* 新商品は2件ずつ。写真を大きく見せたいので、1行の高さを厚く取る */
  if (d.new.length > 0) {
    let first = true;
    for (let i = 0; i < d.new.length; i += 2) {
      const need = (first ? HEAD_ROW_H : 0) + 170 + GAP;
      if (!fits(need)) flush();
      if (first || rows.length === 0) {
        rows.push({
          t: "head",
          mark: "NEW",
          title: first ? d.newTitle : `${d.newTitle}（つづき）`,
          color: C_NEW,
          x: 0,
        });
        used += HEAD_ROW_H;
        first = false;
      }
      rows.push({ t: "wide", items: d.new.slice(i, i + 2) });
      used += 170 + GAP;
    }
  }
  flush();
  return pages.length ? pages : [{ rows: [] }];
}

/** 1枚ぶんを描く */
async function drawSwitchPage(
  d: SwitchPoster,
  page: Page,
  no: number,
  total: number,
  dpi: number
): Promise<HTMLCanvasElement> {
  const s = dpi / 96;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(A4_W * s);
  canvas.height = Math.round(A4_H * s);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas を用意できませんでした");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(s, s);
  ctx.translate(PAPER_X, PAPER_Y);
  ctx.textBaseline = "alphabetic";

  /* ── 見出し ── */
  await drawLogoInto(ctx, 0, 6, 26);
  setPosterFont(ctx, 11, "500");
  ctx.fillStyle = SUB;
  ctx.textAlign = "right";
  ctx.fillText(d.issued, PAPER_W, 26);
  ctx.textAlign = "left";

  ctx.fillStyle = INK;
  ctx.fillRect(0, 48, PAPER_W, 2);

  ctx.letterSpacing = "-0.02em";
  setPosterFont(ctx, 34, "700");
  let tx = 0;
  const part = (text: string, color: string) => {
    ctx.fillStyle = color;
    ctx.fillText(text, tx, 96);
    tx += ctx.measureText(text).width;
  };
  part(`${d.monthLabel} `, INK);
  part("商品切り替え", C_NEW);
  part("のお知らせ", INK);
  ctx.letterSpacing = "0px";

  setPosterFont(ctx, 13, "500");
  ctx.fillStyle = SUB;
  ctx.fillText(d.lead, 0, 124);

  /* ── 中身 ── */
  const cw = colWidth();
  /** 新商品のカードの高さ。**残りの高さをいっぱいに使う**（下が大きく空かないように）。
      最初の1行を置くときに、そこから下に残っている高さを数えて決める */
  let wideH = 0;
  const wideLeft = page.rows.filter((r) => r.t === "wide").length;
  let y = HEAD_H;
  const sideTop = HEAD_H;

  for (const r of page.rows) {
    if (r.t === "head") {
      /* **横に並べる段の見出しだけ**が同じ高さ。ほかは上から順に下げていく
         （ここを取り違えると見出しが重なる。2026年12月19日に直した） */
      drawSectionHead(ctx, r.mark, r.title, r.x, r.side ? sideTop : y, r.color);
      if (!r.side) y += HEAD_ROW_H;
      continue;
    }
    if (r.t === "small") {
      const top = r.side ? sideTop + HEAD_ROW_H : y;
      let h = 0;
      r.items.forEach((it, i) => {
        h = drawSmallCard(ctx, it, r.x + i * (cw + GAP), top, cw, r.color);
      });
      y = r.side ? Math.max(y, top + h + 22) : top + h + 14;
      continue;
    }
    if (!wideH) {
      const room = PAPER_H - FOOT_H - y - GAP;
      wideH = Math.max(150, Math.min(340, (room - GAP * (wideLeft - 1)) / wideLeft));
    }
    const wide = (PAPER_W - GAP) / 2;
    r.items.forEach((it, i) => {
      drawWideCard(ctx, it, i * (wide + GAP), y, wide, wideH);
    });
    y += wideH + GAP;
  }

  /* ── 下の帯 ── */
  const by = PAPER_H - FOOT_H + 14;
  const bh = FOOT_H - 14;
  ctx.fillStyle = "#231f1b";
  roundRectPath(ctx, 0, by, PAPER_W, bh, 10);
  ctx.fill();
  /* 1行に収める（2026年12月19日・松尾さんの指示） */
  setPosterFont(ctx, 18, "700");
  let fx = 20;
  const fpart = (text: string, color: string) => {
    ctx.fillStyle = color;
    ctx.fillText(text, fx, by + bh / 2 + 18 * 0.36);
    fx += ctx.measureText(text).width;
  };
  fpart("商品の切り替え準備", "#e6a86a");
  fpart("をお願いします！", "#ffffff");

  /* お断りの一文。読み落とされては困るので、小さくしすぎない（2026年12月19日） */
  setPosterFont(ctx, 14, "600");
  ctx.fillStyle = SUB;
  ctx.fillText("※販売期間は、変更になる場合がございます。", 0, by - 8);
  if (total > 1) {
    setPosterFont(ctx, 11, "400");
    ctx.fillStyle = FAINT;
    ctx.textAlign = "right";
    ctx.fillText(`${no} / ${total}`, PAPER_W, by - 8);
    ctx.textAlign = "left";
  }

  return canvas;
}

/** 紙をぜんぶ描く。入りきらないぶんは次の紙に送る */
export async function drawSwitchPages(d: SwitchPoster, dpi = 200): Promise<HTMLCanvasElement[]> {
  const pages = planPages(d);
  const out: HTMLCanvasElement[] = [];
  for (let k = 0; k < pages.length; k++) {
    out.push(await drawSwitchPage(d, pages[k], k + 1, pages.length, dpi));
  }
  return out;
}
