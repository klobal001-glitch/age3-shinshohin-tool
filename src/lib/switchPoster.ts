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
const FOOT_H = 78;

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

/** 1枚ぶんを描く */
async function drawSwitchPage(
  d: SwitchPoster,
  page: number,
  pages: number,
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
  ctx.fillText("全店舗スタッフ向け", PAPER_W, 16);
  ctx.fillText(d.issued, PAPER_W, 32);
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

  /* ── 上の段：終了・継続 ──
     件数が3件までなら見本と同じく横に並べる。多いときは上下に分ける */
  const cw = colWidth();
  let y = HEAD_H;
  const headGap = 26;

  const drawGroup = (
    items: SwitchItem[],
    mark: string,
    title: string,
    color: string,
    gx: number,
    gy: number,
    cols: number
  ): number => {
    drawSectionHead(ctx, mark, title, gx, gy, color);
    let yy = gy + headGap;
    let rowH = 0;
    items.forEach((it, i) => {
      const c = i % cols;
      if (c === 0 && i > 0) {
        yy += rowH + GAP;
        rowH = 0;
      }
      const h = drawSmallCard(ctx, it, gx + c * (cw + GAP), yy, cw, color);
      rowH = Math.max(rowH, h);
    });
    return yy + rowH - gy;
  };

  const sideBySide = d.end.length > 0 && d.keep.length > 0 && d.end.length + d.keep.length <= COLS;
  if (sideBySide) {
    const h1 = drawGroup(d.end, "販売終了", d.endTitle, C_END, 0, y, d.end.length);
    const keepX = d.end.length * (cw + GAP);
    const h2 = drawGroup(d.keep, "継続", d.keepTitle, C_KEEP, keepX, y, d.keep.length);
    y += Math.max(h1, h2) + 26;
  } else {
    if (d.end.length > 0) y += drawGroup(d.end, "販売終了", d.endTitle, C_END, 0, y, COLS) + 22;
    if (d.keep.length > 0) y += drawGroup(d.keep, "継続", d.keepTitle, C_KEEP, 0, y, COLS) + 22;
  }

  /* ── 新商品 ── */
  if (d.new.length > 0) {
    drawSectionHead(ctx, "NEW", d.newTitle, 0, y, C_NEW);
    y += headGap;
    const wide = (PAPER_W - GAP) / 2;
    const room = PAPER_H - FOOT_H - y - GAP;
    const rows = Math.ceil(d.new.length / 2);
    /* 残りの高さをいっぱいに使う。下が大きく空くと、紙が間延びして見える */
    const cardH = Math.max(150, Math.min(320, (room - GAP * (rows - 1)) / rows));
    d.new.forEach((it, i) => {
      const c = i % 2;
      const r = Math.floor(i / 2);
      drawWideCard(ctx, it, c * (wide + GAP), y + r * (cardH + GAP), wide, cardH);
    });
    y += rows * cardH + (rows - 1) * GAP;
  }

  /* ── 下の帯 ── */
  const by = PAPER_H - FOOT_H + 14;
  const bh = FOOT_H - 14;
  ctx.fillStyle = "#231f1b";
  roundRectPath(ctx, 0, by, PAPER_W, bh, 10);
  ctx.fill();
  setPosterFont(ctx, 17, "700");
  let fx = 20;
  const fpart = (text: string, color: string) => {
    ctx.fillStyle = color;
    ctx.fillText(text, fx, by + 27);
    fx += ctx.measureText(text).width;
  };
  fpart("各店舗、", "#ffffff");
  fpart("商品の切り替え準備", "#e6a86a");
  fpart("を", "#ffffff");
  ctx.fillStyle = "#ffffff";
  ctx.fillText("お願いします！", 20, by + 50);

  if (pages > 1) {
    setPosterFont(ctx, 11, "400");
    ctx.fillStyle = FAINT;
    ctx.textAlign = "right";
    ctx.fillText(`${page} / ${pages}`, PAPER_W, by - 6);
    ctx.textAlign = "left";
  }

  return canvas;
}

/** 1ページに入る新商品の数（これを超えたら紙を増やす） */
export const SWITCH_NEW_PER_PAGE = 4;

/**
 * 紙をぜんぶ描く。
 * 1枚目に 終了・継続・新商品（4件まで）。新商品が5件以上なら、2枚目から新商品だけ続ける。
 */
export async function drawSwitchPages(d: SwitchPoster, dpi = 200): Promise<HTMLCanvasElement[]> {
  const chunks: SwitchItem[][] = [];
  for (let i = 0; i < Math.max(1, d.new.length); i += SWITCH_NEW_PER_PAGE) {
    chunks.push(d.new.slice(i, i + SWITCH_NEW_PER_PAGE));
  }
  const out: HTMLCanvasElement[] = [];
  for (let k = 0; k < chunks.length; k++) {
    out.push(
      await drawSwitchPage(
        k === 0 ? { ...d, new: chunks[k] } : { ...d, end: [], keep: [], new: chunks[k] },
        k + 1,
        chunks.length,
        dpi
      )
    );
  }
  return out;
}
