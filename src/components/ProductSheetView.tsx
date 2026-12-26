"use client";

import { useEffect, useRef, useState } from "react";
import { useAppData } from "@/hooks/useAppData";
import ProductPicker from "./ProductPicker";
import {
  DEFAULT_INGREDIENT_ROWS,
  createDefaultProductInfo,
  UBER_RATE,
  autoUberPrice,
  effectiveUberPrice,
  formatPrice,
  formatYen,
  ingredientsProgress,
  emptyIngredientRow,
  isBlankIngredientRow,
  isRequiredVisualKey,
  optionalProgress,
  snsProgress,
  requiredProgress,
  requiredVisualFilled,
  requiredVisualTotal,
  isStorePriceFilled,
  patchStorePrice,
  removeStorePrice,
  emptyStorePrice,
  resolveStorePrice,
  storePriceEntries,
} from "@/lib/productInfo";
import {
  GENRE_LABELS,
  ProductInfo,
  STORE_IDS,
  STORE_LABELS,
  StoreId,
  StoreMoney,
  YEN,
  storeMoney,
} from "@/lib/types";
import { SALE_STATUS_LABEL, isInactive, saleStatus } from "@/lib/saleStatus";
import { PriceInput, inputCls } from "./PriceInput";
import { IngredientPhoto, removeProductPhoto } from "./IngredientPhoto";
import { IngredientSubmitSheet } from "./IngredientSubmitSheet";
import { VisualLinkRow, VisualImageAddButton, linkBtnCls } from "./VisualLinkRow";
import { archiveArtwork } from "@/lib/storedArtwork";
import Icon from "@/components/Icon";
import ProductThumb from "@/components/ProductThumb";
import RunTabs, { RunSourceNotice, runView } from "./RunTabs";
import { applyRunPatch, hasOwnDetail, runFieldsOf } from "@/lib/productRun";
import { badge, btn, chip, focusRing, h3, muted } from "@/lib/ui";

/** 入力シートの区切り。番号付きの見出し帯で「島」の境目をはっきりさせる */
function Section({
  id,
  step,
  icon,
  title,
  progress,
  done,
  active,
  children,
}: {
  id: string;
  step: number;
  icon: string;
  title: string;
  progress?: string;
  done?: boolean;
  /** 上のタブで今選ばれているセクションか。タブと同じ色にして対応を示す */
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      /* 枠線をやめて、影だけで浮かせる。今開いているセクションは橙の細い輪郭で示す */
      className={`scroll-mt-4 overflow-hidden rounded-2xl bg-white transition-shadow ${
        active ? "shadow-md ring-1 ring-amber-300" : "shadow-sm"
      }`}
    >
      <div
        className={`flex items-center gap-2.5 border-b px-5 py-4 transition-colors sm:px-6 ${
          active ? "border-amber-200 bg-amber-50" : "border-stone-100"
        }`}
      >
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums text-white ${
            done ? "bg-emerald-600" : active ? "bg-amber-700" : "bg-stone-400"
          }`}
        >
          {step}
        </span>
        <h3 className={h3}>
          <span aria-hidden className="mr-1.5">{icon}</span>
          {title}
        </h3>
        {progress && (
          <span className="ml-auto shrink-0 text-xs tabular-nums text-stone-500">{progress}</span>
        )}
      </div>
      <div className="space-y-3 p-4 sm:p-5">{children}</div>
    </section>
  );
}

/** 上に貼り付いている進捗パネルの下にセクション見出しが来るように送る */
function scrollToSection(sectionId: string) {
  const el = document.getElementById(sectionId);
  if (!el) return;
  const panel = document.getElementById("sheet-progress");
  const offset = (panel?.offsetHeight ?? 0) + 12;
  const scroller = el.closest(".md\\:overflow-y-auto") as HTMLElement | null;
  if (scroller) {
    scroller.scrollTo({ top: el.offsetTop - scroller.offsetTop - offset, behavior: "smooth" });
  } else {
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - offset, behavior: "smooth" });
  }
}

/** シートが縦に長いので、上から探せるように使うスクロール先の一覧 */
type SectionTab = { id: string; label: string; icon: string; filled: number; total: number };

const SECTION_IDS = [
  "sheet-basic",
  "sheet-ingredients",
  "sheet-howto",
  "sheet-visual",
  "sheet-sns",
];

/** 進捗パネルの下に来ている見出しを「今いるセクション」とみなす */
function useActiveSection(ids: string[]) {
  const [active, setActive] = useState(ids[0] ?? "");
  const key = ids.join(",");

  useEffect(() => {
    const panel = document.getElementById("sheet-progress");
    const scroller = panel?.closest(".md\\:overflow-y-auto") as HTMLElement | null;
    const target: HTMLElement | Window = scroller ?? window;

    let frame = 0;
    const update = () => {
      frame = 0;
      const line = (panel?.getBoundingClientRect().bottom ?? 0) + 24;
      let current = ids[0] ?? "";
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= line) current = id;
      }
      setActive(current);
    };
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(update);
    };

    update();
    target.addEventListener("scroll", onScroll, { passive: true });
    /* 画面が狭いときは中の枠ではなくページ全体が動くので、両方を見る */
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      target.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return active;
}

/**
 * 上部のタブ。押すとその見出しまでスクロールする。
 *
 * 「このタブが、下のどれのことか」が一目で分かるように、
 * 見出しと同じ番号の丸と絵文字をタブにも出し、見ているセクションでは
 * タブと見出しの両方を同じ茶色にする。選ばれたタブは下線を切って、
 * 下の中身へ口が開いているように見せる。
 */
function SectionTabs({
  tabs,
  active,
  inactive,
}: {
  tabs: SectionTab[];
  active: string;
  /** 販売終了・廃盤の商品では、区切り線もグレーにする */
  inactive: boolean;
}) {
  /* 狭い画面ではタブが横に流れて画面外に出るので、
     今いるセクションのタブが必ず見えるところに来るようにする */
  const activeRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [active]);

  return (
    <nav
      aria-label="シート内の移動"
      /* 常に1行。狭い画面でも折り返さず横に流す（折り返すと貼り付いた見出しが画面の
         半分近くを占めてしまい、肝心の入力欄が見えなくなるため） */
      className={`scroll-x-clean mt-3 flex flex-nowrap gap-1 overflow-x-auto print:hidden sm:border-b ${
        inactive ? "sm:border-stone-300" : "sm:border-amber-300"
      }`}
    >
      {tabs.map((t, i) => {
        const isActive = t.id === active;
        const done = t.total > 0 && t.filled === t.total;
        return (
          <button
            key={t.id}
            type="button"
            ref={isActive ? activeRef : undefined}
            aria-current={isActive ? "true" : undefined}
            onClick={() => scrollToSection(t.id)}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-1.5 text-xs transition sm:-mb-px sm:rounded-b-none sm:px-3 sm:py-2 ${
              isActive
                ? "border-amber-300 bg-white font-medium text-amber-900 sm:border-b-white"
                : "border-transparent text-stone-500 hover:bg-white/60 hover:text-stone-800"
            }`}
          >
            <span
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums text-white ${
                done ? "bg-emerald-600" : isActive ? "bg-amber-700" : "bg-stone-400"
              }`}
            >
              {i + 1}
            </span>
            <span aria-hidden className="hidden sm:inline">
              {t.icon}
            </span>
            {t.label}
            <span className={`tabular-nums ${done ? "text-emerald-600" : "text-stone-400"}`}>
              {t.filled}/{t.total}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

/**
 * 項目の入力状況を示す小さな点。緑＝入力済み、赤＝未入力。
 * 任意の項目は、空でも困らないので赤ではなく薄いグレーにする。
 */
function Dot({ filled, optional }: { filled: boolean; optional?: boolean }) {
  return (
    <span
      aria-hidden
      className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
        filled ? "bg-emerald-500" : optional ? "bg-stone-300" : "bg-red-500"
      }`}
    />
  );
}

function Field({
  label,
  children,
  hint,
  hintTone,
  filled,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
  /** 目安をはみ出しているときに赤くする */
  hintTone?: "danger";
  /** 渡すと必須項目として扱い、左に点を出す */
  filled?: boolean;
}) {
  return (
    <div>
      {/* 狭い画面では補足を次の行に落とす（ラベル自体が途中で折れると読みにくいため） */}
      <label className="mb-1 flex flex-wrap items-center gap-x-1.5 text-sm font-medium text-stone-600">
        <span className="flex items-center gap-1.5">
          {filled !== undefined && <Dot filled={filled} />}
          {label}
        </span>
        {hint && (
          <span
            className={`basis-full text-xs font-normal sm:basis-auto ${
              hintTone === "danger" ? "font-medium text-red-600" : "text-stone-400"
            }`}
          >
            {hint}
          </span>
        )}
      </label>
      {children}
    </div>
  );
}

/**
 * 中身の量に合わせて高さが伸びる文章欄。
 * 2〜3行の枠の中で長文をスクロールしながら書かなくて済むようにする。
 * rows で指定した高さを下限として、それより短くはならない。
 */
function AutoTextarea({
  rows,
  value,
  onChange,
  maxLength,
}: {
  rows: number;
  value: string;
  onChange: (v: string) => void;
  maxLength?: number;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const minHeightRef = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // 最初の1回だけ、rows で決まる高さを下限として覚えておく
    if (minHeightRef.current === 0) minHeightRef.current = el.offsetHeight;
    el.style.height = "auto";
    const border = el.offsetHeight - el.clientHeight;
    el.style.height = `${Math.max(el.scrollHeight + border, minHeightRef.current)}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={rows}
      maxLength={maxLength}
      className={`${inputCls} resize-none overflow-hidden`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** 表のセル。書き込める欄と分かるように、枠と白い背景を常に出す */
const cellCls =
  "w-full rounded border border-stone-300 bg-white px-2 py-1.5 text-sm placeholder:text-stone-300 hover:border-stone-400 focus:border-amber-500 focus:outline-none";

/**
 * URLを入れる欄。http(s) が入っていれば右に「開く」を出す。
 * 貼っただけだと文字が並ぶだけで、確認しに行けないため。
 */
function UrlInput({
  id,
  value,
  placeholder,
  onChange,
}: {
  id?: string;
  value: string;
  placeholder?: string;
  onChange: (v: string) => void;
}) {
  const url = value.trim();
  const canOpen = /^https?:\/\//i.test(url);

  return (
    <div className="flex items-center gap-2">
      <input
        id={id}
        className={inputCls}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {canOpen && (
        <a href={url} target="_blank" rel="noreferrer" className={linkBtnCls} title="別タブで開く">
          開く
        </a>
      )}
    </div>
  );
}

/** 元価格＋そのUber価格（自動計算）のセット */
function PriceBlock({
  id,
  label,
  note,
  filled,
  base,
  uber,
  notSold,
  notSoldLabel,
  notSoldNote,
  money = YEN,
  onBase,
  onUber,
  onNotSold,
  onRemove,
}: {
  id: string;
  label: string;
  /** 見出しの下に一段小さく添える案内 */
  note?: string;
  /** 必須項目のときだけ渡す。渡すと左に赤／緑の点が出る */
  filled?: boolean;
  base: number | null;
  uber: number | null;
  /** この店舗では売らない商品（店舗限定など）。価格が無くても充足とみなす */
  notSold: boolean;
  /** 「取り扱いなし」の言い方。標準価格と店舗別で文が変わる */
  notSoldLabel: string;
  notSoldNote: string;
  /** お金の単位。海外の店は現地の記号で入れ、Uber価格の欄も出さない */
  money?: StoreMoney;
  onBase: (v: number | null) => void;
  onUber: (v: number | null) => void;
  onNotSold: (v: boolean) => void;
  /** 店舗別の例外だけ、行ごと消せる（標準価格と嘉麻は消せない） */
  onRemove?: () => void;
}) {
  const auto = autoUberPrice(base);
  const isManual = uber !== null;
  const fmt = (v: number | null) => (v === null ? "" : `${money.symbol}${v.toLocaleString("ja-JP")}`);

  return (
    <div className="rounded-xl bg-stone-50 p-3">
      {onRemove && (
        <div className="mb-1 flex justify-end">
          <button
            type="button"
            className={btn("danger", "min-h-9 px-2.5 py-1 text-xs md:min-h-0")}
            onClick={onRemove}
          >
            この店の価格を消す
          </button>
        </div>
      )}
      <Field label={label} filled={filled}>
        {notSold ? (
          <div className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-500">
            {notSoldNote}
          </div>
        ) : (
          <PriceInput
            id={id}
            value={base}
            placeholder={money.sample}
            symbol={money.symbol}
            onChange={onBase}
          />
        )}
        {note && <p className="mt-1 text-xs text-stone-400">{note}</p>}
      </Field>
      <label className="mt-2 flex items-center gap-2 text-sm text-stone-600">
        <input
          type="checkbox"
          className="h-4 w-4 accent-amber-600"
          checked={notSold}
          onChange={(e) => onNotSold(e.target.checked)}
        />
        {notSoldLabel}
      </label>
      {/* 取り扱いがないなら Uber 価格も出さない。入れた価格は消さずに残す */}
      {/* Uber Eats を使っていない店（海外など）は、欄そのものを出さない */}
      <div className={`mt-3 ${notSold || !money.hasUber ? "hidden" : ""}`}>
        <div className="mb-1 flex items-center gap-2">
          <label className="block text-sm font-medium text-stone-600">
            └ Uber Eats 価格（税込）
          </label>
          {isManual ? (
            <>
              <span className="rounded-full bg-stone-200 px-2 py-0.5 text-xs text-stone-600">
                手入力
              </span>
              <button
                type="button"
                className="text-xs text-amber-700 hover:underline"
                onClick={() => onUber(null)}
              >
                自動に戻す
              </button>
            </>
          ) : (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
              自動（× {UBER_RATE}）
            </span>
          )}
        </div>
        <PriceInput
          value={effectiveUberPrice(uber, base)}
          muted={!isManual}
          placeholder={auto === null ? "元価格を入れると自動計算" : ""}
          onChange={onUber}
        />
        <p className="mt-1 text-xs text-stone-400">
          {isManual
            ? `自動計算なら ${auto === null ? "―" : fmt(auto)} です。`
            : "元価格を変えると自動で更新されます。直接入力すると手入力に切り替わります。"}
        </p>
      </div>
    </div>
  );
}

/**
 * 店舗1つぶんの価格。中身は標準価格と同じ PriceBlock を使い回す
 * （似て非なる入力欄を増やさないため）。
 */
function StorePriceBlock({
  info,
  store,
  filled,
  patch,
  onRemove,
}: {
  info: ProductInfo;
  store: StoreId;
  /** 必須の店（嘉麻）のときだけ渡す */
  filled?: boolean;
  patch: (p: Partial<ProductInfo>) => void;
  onRemove?: () => void;
}) {
  const value = info.priceByStore[store] ?? { price: null, uber: null, notSold: false };
  const set = (change: Partial<typeof value>) =>
    patch({ priceByStore: patchStorePrice(info, store, change) });

  return (
    <PriceBlock
      id={`f-price-${store}`}
      label={`販売価格（${STORE_LABELS[store]}／税込）`}
      filled={filled}
      base={value.price}
      uber={value.uber}
      notSold={value.notSold}
      notSoldLabel="この店舗では取り扱いなし"
      notSoldNote="この店舗では取り扱いません"
      money={storeMoney(store)}
      onBase={(v) => set({ price: v })}
      onUber={(v) => set({ uber: v })}
      onNotSold={(v) => set({ notSold: v })}
      onRemove={onRemove}
    />
  );
}

/**
 * 標準と違う価格の店を足すところ。
 * 押すまで店の一覧は出さない（ほとんどの商品は全店同じ価格なので、
 * いつも出しておくと画面が騒がしくなる）。
 */
function AddStorePrice({
  stores,
  onAdd,
}: {
  stores: StoreId[];
  onAdd: (store: StoreId) => void;
}) {
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button type="button" className={btn("secondary", "mt-3")} onClick={() => setOpen(true)}>
        ＋ 店舗別の価格を足す
      </button>
    );
  }

  return (
    <div className="mt-3 rounded-xl bg-stone-50 p-3">
      <p className="mb-2 text-sm text-stone-600">
        標準と値段が違う店を選んでください（海外の店もここから足せます）
      </p>
      <div className="flex flex-wrap gap-2">
        {stores.map((id) => (
          <button
            key={id}
            type="button"
            className={chip(false)}
            onClick={() => {
              onAdd(id);
              setOpen(false);
            }}
          >
            ＋ {STORE_LABELS[id]}
            {storeMoney(id).symbol !== YEN.symbol && `（${storeMoney(id).symbol}）`}
          </button>
        ))}
        <button type="button" className={btn("quiet")} onClick={() => setOpen(false)}>
          やめる
        </button>
      </div>
      <p className={`mt-2 ${muted}`}>
        足した直後は標準価格が入っています。違う金額に直してください。
        海外の店は空で足すので、現地の金額をそのまま入れてください。
      </p>
    </div>
  );
}

/** 指定した入力欄まで画面を送って、カーソルを入れる */
function focusInput(elementId: string) {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  window.setTimeout(() => {
    try {
      (el as HTMLElement).focus({ preventScroll: true });
    } catch {
      (el as HTMLElement).focus();
    }
  }, 350);
}

export default function ProductSheetView({
  app,
  onOpenSwitcher,
}: {
  app: ReturnType<typeof useAppData>;
  onOpenSwitcher?: () => void;
}) {
  const { selectedProduct, getInfo, updateInfo, resetProductInfo, saveState, retrySave } = app;
  const [copyMsg, setCopyMsg] = useState("");
  /** 入力済みの項目を隠して、残っている必須項目だけを出す */
  const [onlyEmpty, setOnlyEmpty] = useState(false);
  /** 材料の提出シートを開いているか */
  const [submitOpen, setSubmitOpen] = useState(false);
  /**
   * ビジュアルで見ている過去の年。null なら一番新しい年。
   * 商品を切り替えたときに前の商品の年が残らないよう、商品IDも一緒に持つ。
   */
  /** 今どのセクションを見ているか。タブと見出しの両方を同じ色にするのに使う */
  const activeSection = useActiveSection(SECTION_IDS);

  if (!selectedProduct) {
    return <ProductPicker app={app} onOpenSwitcher={onOpenSwitcher} />;
  }

  /* 商品そのものの中身。ホーム画面の締め切り・進捗は、こちら（＝今準備中の回）だけを見る */
  const baseInfo = getInfo(selectedProduct.id);
  /* いま選んでいる回。null なら今準備中の回 */
  const selectedRunLabel =
    app.runTab && app.runTab.productId === selectedProduct.id && app.runTab.label !== (baseInfo.runLabel || "")
      ? app.runTab.label
      : null;
  const selectedRun = selectedRunLabel
    ? baseInfo.runs.find((r) => r.label === selectedRunLabel) ?? null
    : null;
  /* 画面に出す中身は、選んでいる回のもの。回ごとの記録が無い回は今の回の内容を見せる */
  const info: typeof baseInfo = selectedRun
    ? { ...baseInfo, ...runFieldsOf(baseInfo, selectedRun) }
    : baseInfo;
  const genre = selectedProduct.genre;
  /* 販売終了・廃盤の商品は、上部の帯と進捗バーをグレーにして一目で分かるようにする */
  const status = saleStatus(info);
  const inactive = isInactive(status);
  const req = requiredProgress(info, genre);
  const opt = optionalProgress(info, genre);
  const ing = ingredientsProgress(info);

  /**
   * 直しをどこへ書くかを振り分ける。
   * 今の回なら商品の本体へ、ほかの回を選んでいるならその回へ。
   * 品名など商品で1つのものは、どの回を見ていても本体へ入る。
   */
  const patch = (p: Partial<typeof info>) => {
    updateInfo(selectedProduct.id, applyRunPatch(baseInfo, selectedRunLabel, p));
  };

  /* ---------------- 必須項目の一覧（点の表示と「次の未入力へ」で使う） --------------- */

  const ingredientsFilled = info.ingredients.some((i) => i.nameJa && i.amount);
  const firstOpenIngredient = Math.max(
    0,
    info.ingredients.findIndex((i) => !(i.nameJa && i.amount))
  );
  const visualFilledOf = (links: string[]) => links.some((l) => l.trim());

  /* 取り扱いのない店舗は、価格が無くても入力済みとみなす。
     必須は「標準価格」と「嘉麻」の2件。ほかの店の例外は任意 */
  const baseDone = info.priceBase !== null || info.priceBaseNotSold;
  const kamaDone = isStorePriceFilled(info, "kama");
  /* 嘉麻は必須なので常に出す。それ以外は入っている店だけ並べる */
  const storeExceptions = storePriceEntries(info).filter((e) => e.store !== "kama");
  const addableStores = STORE_IDS.filter((id) => id !== "kama" && !info.priceByStore[id]);

  const requiredItems: { filled: boolean; focusId: string }[] = [
    { filled: !!info.nameJa, focusId: "f-nameJa" },
    { filled: !!info.slipName, focusId: "f-slipName" },
    { filled: !!info.releaseDate, focusId: "f-releaseDate" },
    /* 「不要」にした商品は、次の未入力へ飛ぶ順番からも外す */
    ...(info.noAlcoholPorkNa
      ? []
      : [{ filled: info.noAlcoholPork !== null, focusId: "f-noAlcoholPork" }]),
    { filled: baseDone, focusId: "f-priceBase" },
    { filled: kamaDone, focusId: "f-price-kama" },
    { filled: ingredientsFilled, focusId: `f-ing-ja-${firstOpenIngredient}` },
    ...info.visualDownloads
      .filter((v) => isRequiredVisualKey(genre, v.key, v))
      .map((v) => ({
        filled: visualFilledOf(v.links),
        focusId: `f-visual-${v.key}`,
      })),
  ];

  const nextEmpty = requiredItems.find((r) => !r.filled);

  const jumpToNextEmpty = () => {
    if (!nextEmpty) return;
    focusInput(nextEmpty.focusId);
  };

  /** 「未入力だけ表示」がONのとき、埋まっている必須項目と任意項目は隠す */
  const showRequired = (filled: boolean) => !onlyEmpty || !filled;
  const showOptional = () => !onlyEmpty;

  // セクションごとの入力状況（見出しの右に出す目安）
  /* NOアルコール・NOポークを「不要」にした商品は、この8件から外して7件で数える */
  const BASIC_TOTAL = info.noAlcoholPorkNa ? 7 : 8;
  const basicFilled = [
    !!info.nameJa,
    !!info.slipName,
    ...(info.noAlcoholPorkNa ? [] : [info.noAlcoholPork !== null]),
    !!info.releaseDate,
    !!info.endDate || info.ongoing,
    !!info.nameEn,
    baseDone,
    kamaDone,
  ].filter(Boolean).length;
  const howtoFilled = [!!info.howToVideoUrl, !!info.recipeNotes].filter(Boolean).length;
  /* ビジュアルの進捗は「必須ぶん」で数える。レギュラー商品は3件で完成 */
  const visualFilled = requiredVisualFilled(info, genre);
  const visualTotal = requiredVisualTotal(genre, info);
  /* レギュラー商品は発売時のPR文面5件を数えないので、2件で完成になる */
  const sns = snsProgress(info, genre);
  const snsFilled = sns.filled;
  const SNS_TOTAL = sns.total;

  /** 上部タブに出す、セクションごとの入力状況 */
  const sectionTabs: SectionTab[] = [
    { id: "sheet-basic", label: "基本データ", icon: "🧾", filled: basicFilled, total: BASIC_TOTAL },
    { id: "sheet-ingredients", label: "材料", icon: "🥘", filled: ing.filled, total: ing.total },
    { id: "sheet-howto", label: "作り方", icon: "👩‍🍳", filled: howtoFilled, total: 2 },
    {
      id: "sheet-visual",
      label: "ビジュアル",
      icon: "🖼️",
      filled: visualFilled,
      total: visualTotal,
    },
    { id: "sheet-sns", label: "SNS・PR", icon: "📣", filled: snsFilled, total: SNS_TOTAL },
  ];

  /* ---------------------------------- 材料 ---------------------------------- */

  const updateIngredient = (idx: number, patchRow: Partial<(typeof info.ingredients)[number]>) => {
    const next = info.ingredients.map((row, i) => (i === idx ? { ...row, ...patchRow } : row));
    patch({ ingredients: next });
  };

  const addIngredient = () => patch({ ingredients: [...info.ingredients, emptyIngredientRow()] });

  const removeIngredient = (idx: number) => {
    /* 行ごと消すときは、その行の写真（2枚とも）も置き場から片付ける */
    const row = info.ingredients[idx];
    if (row?.photoPath) void removeProductPhoto(row.photoPath);
    if (row?.photoPath2) void removeProductPhoto(row.photoPath2);
    patch({ ingredients: info.ingredients.filter((_, i) => i !== idx) });
  };

  const blankIngredientCount = info.ingredients.filter(isBlankIngredientRow).length;

  /** 入力済みの行だけ残す。少なすぎるときは入力用の空行を DEFAULT_INGREDIENT_ROWS まで補う */
  const removeBlankIngredients = () => {
    const kept = info.ingredients.filter((row) => !isBlankIngredientRow(row));
    const rows = [...kept];
    while (rows.length < DEFAULT_INGREDIENT_ROWS) {
      rows.push(emptyIngredientRow());
    }
    patch({ ingredients: rows });
  };

  const blankIngredientsRemovable =
    info.ingredients.length -
    Math.max(info.ingredients.length - blankIngredientCount, DEFAULT_INGREDIENT_ROWS);

  /**
   * 表の中で Enter を押したときの動き。
   * 最後の行なら行を1つ増やして、同じ列の次の行にカーソルを移す。
   * （右のセルへは Tab。ブラウザ標準の動きをそのまま使う）
   */
  const onIngredientEnter = (
    e: React.KeyboardEvent<HTMLInputElement>,
    idx: number,
    column: "ja" | "en" | "amount" | "spec"
  ) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const isLast = idx === info.ingredients.length - 1;
    if (isLast) addIngredient();
    const nextId = `f-ing-${column}-${idx + 1}`;
    window.setTimeout(() => document.getElementById(nextId)?.focus(), isLast ? 30 : 0);
  };

  /** 表のセルは specs の1つ目を扱う。2つ目以降は行の下に続けて出す */
  const setFirstSpec = (idx: number, value: string) => {
    const row = info.ingredients[idx];
    const specs = row.specs.length > 0 ? row.specs.map((s, i) => (i === 0 ? value : s)) : [value];
    updateIngredient(idx, { specs });
  };

  /* -------------------------------- ビジュアル -------------------------------- */

  /**
   * ビジュアルは年ごとに作り直すことがある。
   * visualDownloads が「一番新しい年（今準備している年）」で、必須の数え方・
   * カード画像・入力率はすべてそちらだけを見る。過去の年は参照用。
   */
  const run = runView(app, info);

  /* 「販売の回」で切り替える。期間・価格・材料・作り方・ビジュアル・紹介文・タスクは
     すべて回ごとに別々に持てる。品名だけは商品で1つ（名前を変えるときは別商品を作る） */
  const shownVisuals = info.visualDownloads;
  /* 今準備中ではない回を見ているか。直せないという意味ではなく、表示の注意書きに使う */
  const viewingPast = !!selectedRun;

  const updateVisual = (key: string, links: string[]) => {
    patch({
      visualDownloads: info.visualDownloads.map((v) => (v.key === key ? { ...v, links } : v)),
    });
  };

  /**
   * その商品に「このビジュアルは無い」印を切り替える。
   *
   * レギュラー商品はInstagram投稿やポスターを作らないので、枠が未入力のまま
   * 残り続けて進捗が実態と合わなかった。押すと分母から外れる。
   * 逆にバナナブリュレのようにシーズンから移ってきて全部そろっている商品は、
   * 「あります」に戻すとジャンルの既定を無視して必須に数える。
   */
  const toggleVisualNa = (key: string) => {
    /* いまの値を反転させる。
       以前はここに「いまの状態」をそのまま渡していたため、押しても値が変わらず、
       「ありません」にしても必須の数から外れなかった（2026-11-06 修正）。
       呼ぶ側が値を渡す形だと同じ取り違えが起きるので、**この中だけで反転させる** */
    patch({
      visualDownloads: info.visualDownloads.map((v) =>
        v.key === key ? { ...v, na: v.na !== true } : v
      ),
    });
  };

  /**
   * 新しい年を作る。今の内容は過去の年として残し、新しい年は空から始める。
   * 前の年のリンクが残っていて古い画像を使ってしまう事故を避けるため。
   */
  /** 回の名前を変える。移行してきた「2025」のような名前を「2025 通常」に直すため */
  const renameRun = (label: string) => {
    const next = prompt("この回の新しい名前", label)?.trim();
    if (!next || next === label) return;
    if (next === info.runLabel || info.runs.some((r) => r.label === next)) {
      alert(`「${next}」はすでにあります。`);
      return;
    }
    if (label === info.runLabel) {
      app.updateInfo(selectedProduct.id, { runLabel: next });
    } else {
      app.updateInfo(selectedProduct.id, {
        runs: info.runs.map((r) => (r.label === label ? { ...r, label: next } : r)),
      });
      app.setRunTab({ productId: selectedProduct.id, label: next });
    }
  };

  /**
   * 新しい「販売の回」を始める。
   * いまの 発売月・販売終了月・ビジュアル・チェック を丸ごと「終わった回」として残し、
   * 新しい回を空から始める。品名・材料・価格・レシピ・紹介文はそのまま。
   */
  const addRun = () => {
    const next = prompt("新しく始める回の名前（例: 2026 ハロウィン）")?.trim();
    if (!next) return;
    if (next === info.runLabel || info.runs.some((r) => r.label === next)) {
      alert(`「${next}」はすでにあります。`);
      return;
    }
    let label = info.runLabel;
    if (!label) {
      label =
        prompt("いま入っている内容は、どの回のものですか？（例: 2026 通常）")?.trim() ?? "";
      if (!label) return;
    }
    if (
      !confirm(
        `「${selectedProduct.name}」に ${next} を追加します。\n\n` +
          `いまの 発売月・販売終了月・ビジュアル・チェック は「${label}」として残ります。\n` +
          `${next} は空から始まります（品名・材料・価格・レシピ・紹介文はそのままです）。\n\n` +
          "よろしいですか？"
      )
    )
      return;
    app.updateInfo(selectedProduct.id, {
      runLabel: next,
      runs: [
        {
          label,
          releaseDate: info.releaseDate,
          endDate: info.endDate,
          ongoing: info.ongoing,
          visuals: info.visualDownloads,
          taskState: app.getTaskState(selectedProduct.id),
        },
        ...info.runs,
      ],
      releaseDate: "",
      endDate: "",
      ongoing: false,
      visualDownloads: createDefaultProductInfo().visualDownloads,
    });
    app.setProductTasks(selectedProduct.id, {});
    app.setRunTab(null);
  };

  /**
   * 追加欄に入っている URL を登録して、欄を空にする。
   * 改行や空白で区切って複数まとめて貼り付けてもよい。
   */
  const commitVisualInput = (el: HTMLInputElement, key: string, links: string[]) => {
    const added = el.value.split(/\s+/).map((v) => v.trim()).filter(Boolean);
    if (added.length === 0) return;
    updateVisual(key, [...links, ...added]);
    el.value = "";
  };

  /** 貼り付けた URL を Enter で登録する */
  const onVisualPaste = (e: React.KeyboardEvent<HTMLInputElement>, key: string, links: string[]) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    commitVisualInput(e.currentTarget, key, links);
  };

  /* --------------------------------- 書き出し --------------------------------- */

  const buildExportText = () => {
    const lines = [
      `【${info.nameJa || selectedProduct.name}】`,
      `ジャンル：${selectedProduct.genre ? GENRE_LABELS[selectedProduct.genre] : "（指定なし）"}`,
      `発売日：${info.releaseDate || "―"}　販売終了日：${info.ongoing ? "継続販売中" : info.endDate || "―"}`,
      `NOアルコール・NOポーク：${info.noAlcoholPork === "mark" ? "マークを付ける" : info.noAlcoholPork === "nomark" ? "マークを付けない" : "未設定"}`,
      `伝票記載名：${info.slipName}`,
      `品名（英語）：${info.nameEn}`,
      `Instagram投稿文：${info.instagramPost}`,
      `販売価格（標準）：${
        info.priceBaseNotSold ? "取り扱いなし" : formatYen(info.priceBase) || "―"
      }`,
      ...(info.priceBaseNotSold
        ? []
        : [`　└ Uber：${formatYen(effectiveUberPrice(info.priceBaseUber, info.priceBase)) || "―"}`]),
      /* 標準と違う店だけ、店舗名を付けて並べる（例外が無ければ標準価格の2行だけ） */
      ...storePriceEntries(info).flatMap(({ store, value }) => [
        `販売価格（${STORE_LABELS[store]}）：${
          value.notSold ? "取り扱いなし" : formatPrice(value.price, store) || "―"
        }`,
        /* Uber Eats を使っていない店（海外など）は、書き出しにも出さない */
        ...(value.notSold || !storeMoney(store).hasUber
          ? []
          : [`　└ Uber：${formatPrice(effectiveUberPrice(value.uber, value.price), store) || "―"}`]),
      ]),
      "",
      "■材料",
      ...info.ingredients
        .filter((i) => i.nameJa)
        .map((i) => `・${i.nameJa}（${i.nameEn}） ${i.amount}`),
      "",
      `作り方動画：${info.howToVideoUrl}`,
      "",
      "■SNS/PR文章",
      `紹介文（日本語）：${info.descriptionJa}`,
      `紹介文（英語）：${info.descriptionEn}`,
      `Instagram：${info.igCaption}`,
      `X：${info.xCaption}`,
      `Threads：${info.threadsCaption}`,
      `関係者一斉メール：${info.pressEmail}`,
      `PR TIMES URL：${info.prTimesUrl}`,
    ];
    return lines.join("\n");
  };

  const copyForExport = async () => {
    try {
      await navigator.clipboard.writeText(buildExportText());
      setCopyMsg("コピーしました");
    } catch {
      setCopyMsg("コピーに失敗しました（ブラウザの権限をご確認ください）");
    }
    setTimeout(() => setCopyMsg(""), 2500);
  };

  const saveLabel =
    saveState === "saving"
      ? "保存中…"
      : saveState === "saved"
        ? "保存しました"
        : saveState === "error"
          ? "保存できませんでした"
          : "自動保存";
  const saveCls =
    saveState === "saving"
      ? "bg-amber-100 text-amber-800"
      : saveState === "saved"
        ? "bg-emerald-100 text-emerald-700"
        : saveState === "error"
          ? "bg-red-100 text-red-700"
          : "bg-stone-100 text-stone-500";

  return (
    <div className="space-y-6 print:space-y-2">
      <div className="print:hidden">
        <ProductPicker app={app} onOpenSwitcher={onOpenSwitcher} />
      </div>

      <div
        id="sheet-progress"
        className={`sticky top-0 z-20 rounded-2xl p-3 shadow-md backdrop-blur print:static print:bg-white print:shadow-none sm:p-4 ${
          inactive ? "bg-stone-100/90" : "bg-white/90"
        }`}
      >
        {/* 貼り付く帯なので、1行に収める。詳しい内訳は下の「入力の状況」に出す。
            下までスクロールすると何の商品か分からなくなるので、商品名もここに出す
            （2026年9月13日・松尾さん）。押せば商品を切り替えられる */}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button
            type="button"
            onClick={onOpenSwitcher}
            /* 狭い画面では商品名だけで1行を使う。右に詰めると名前が1〜2文字に潰れる */
            className={`flex min-w-0 basis-full items-center gap-2 rounded-lg px-1.5 py-1 text-left transition hover:bg-stone-100 sm:flex-1 sm:basis-auto ${focusRing}`}
          >
            <ProductThumb info={info} />
            <span className="min-w-0 truncate font-semibold text-stone-900">
              {selectedProduct.name}
            </span>
            <Icon name="chevronDown" className="h-3.5 w-3.5 shrink-0 text-stone-400" />
          </button>
          {inactive && <span className={badge("neutral", "shrink-0")}>{SALE_STATUS_LABEL[status]}</span>}
          <span className={badge(inactive ? "neutral" : "accent", "shrink-0 tabular-nums")}>
            必須 {req.filled}/{req.total}
          </span>
          <span className={`shrink-0 text-xs ${saveCls} rounded-full px-2.5 py-0.5`}>{saveLabel}</span>
          {saveState === "error" && (
            <button type="button" className={btn("secondary", "shrink-0 !min-h-0 !py-1 !text-xs")} onClick={retrySave}>
              再試行
            </button>
          )}
          <button
            type="button"
            disabled={!nextEmpty}
            onClick={jumpToNextEmpty}
            className={`${btn("primary", "shrink-0")} print:hidden`}
          >
            {nextEmpty ? "次の未入力へ →" : "すべて入力済み"}
          </button>
        </div>

        <div
          className={`mt-3 h-1 overflow-hidden rounded-full ${
            inactive ? "bg-stone-300/60" : "bg-stone-200"
          }`}
        >
          <div
            className={`h-full rounded-full transition-all ${
              inactive ? "bg-stone-400" : req.filled === req.total ? "bg-emerald-600" : "bg-amber-600"
            }`}
            style={{ width: `${req.total ? (req.filled / req.total) * 100 : 0}%` }}
          />
        </div>

        <SectionTabs tabs={sectionTabs} active={activeSection} inactive={inactive} />
      </div>

      {/* 貼り付く帯を1行に収めたぶん、こまかい話はこの行に置く */}
      <div className="-mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 px-1 print:hidden">
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-stone-600 md:min-h-0">
          <input
            type="checkbox"
            className="h-5 w-5 accent-amber-700 md:h-4 md:w-4"
            checked={onlyEmpty}
            onChange={(e) => setOnlyEmpty(e.target.checked)}
          />
          未入力だけ表示
        </label>
        <span className="text-sm tabular-nums text-stone-500">
          任意 {opt.filled}/{opt.total}
        </span>
        <details className="ml-auto">
          <summary className={`cursor-pointer list-none ${muted} hover:text-stone-700`}>
            数え方について
          </summary>
          <p className={`mt-1 ${muted}`}>
            必須が揃うと100%です。各サイズのビジュアルは、リンクが1つでも入っていれば充足とみなします。詳細スペック・使用材料＋手順・SNS/PR文面などの「任意」は、空でもOKです。
          </p>
        </details>
      </div>

      {/* 販売の回の切り替え。どの区画を直すときも、いまどの回を見ているかが分かるように
          いちばん上に置く（タスク画面と同じ場所・同じ見た目） */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-1 print:hidden">
        <span className="mr-0.5 text-xs text-stone-500">販売の回</span>
        <RunTabs app={app} info={info} onAddRun={addRun} onRenameRun={renameRun} />
      </div>

      {viewingPast && (
        <RunSourceNotice
          label={run.viewingLabel}
          current={run.currentLabel}
          ownDetail={hasOwnDetail(selectedRun)}
          copiedFrom={selectedRun?.copiedFrom}
        />
      )}

      <Section
        id="sheet-basic"
        active={activeSection === "sheet-basic"}
        step={1}
        icon="🧾"
        title="基本データ"
        progress={`${basicFilled}/${BASIC_TOTAL}`}
        done={basicFilled === BASIC_TOTAL}
      >
        {/* 仲間同士を左右に並べる：品名と英語名／伝票記載名とマーク／発売日と終了日 */}
        <div className="grid gap-4 sm:grid-cols-2">
          {showRequired(!!info.nameJa) && (
            <Field
              label="品名（日本語）"
              hint="産地名は前に置く（例：青森県 シナモンアップルパイ）"
              filled={!!info.nameJa}
            >
              <input
                id="f-nameJa"
                className={inputCls}
                value={info.nameJa}
                onChange={(e) => patch({ nameJa: e.target.value })}
              />
            </Field>
          )}
          {showOptional() && (
            <Field label="英語（品名）" hint="担当AIが記入・空欄でOK">
              <input className={inputCls} value={info.nameEn} onChange={(e) => patch({ nameEn: e.target.value })} />
            </Field>
          )}
          {showRequired(!!info.slipName) && (
            <Field label="伝票記載名" filled={!!info.slipName}>
              <input
                id="f-slipName"
                className={inputCls}
                value={info.slipName}
                onChange={(e) => patch({ slipName: e.target.value })}
              />
            </Field>
          )}
          {/* 揚げサンド以外（フルーツサンド・スイーツサンド・ドリンクなど）は、この確認をしない。
              ジャンルだけでは割り切れない（「単品」「店舗限定」には揚げサンドも混ざる）ので、
              商品ごとに「不要」を押して外せるようにしている（2026年12月26日・松尾さんの依頼） */}
          {(info.noAlcoholPorkNa || showRequired(info.noAlcoholPork !== null)) && (
            <Field
              label="NOアルコール・NOポーク"
              filled={info.noAlcoholPorkNa ? undefined : info.noAlcoholPork !== null}
            >
              <div className="flex flex-wrap items-center gap-2">
                {info.noAlcoholPorkNa ? (
                  <span className="text-sm text-stone-400">
                    この商品では使いません（揚げサンド以外）
                  </span>
                ) : (
                  <>
                    <button
                      id="f-noAlcoholPork"
                      className={`rounded-lg border px-3 py-1.5 text-sm ${
                        info.noAlcoholPork === "mark"
                          ? "border-amber-600 bg-amber-600 text-white"
                          : "border-stone-300 text-stone-600"
                      }`}
                      onClick={() => patch({ noAlcoholPork: "mark" })}
                    >
                      マークを付ける
                    </button>
                    <button
                      className={`rounded-lg border px-3 py-1.5 text-sm ${
                        info.noAlcoholPork === "nomark"
                          ? "border-amber-600 bg-amber-600 text-white"
                          : "border-stone-300 text-stone-600"
                      }`}
                      onClick={() => patch({ noAlcoholPork: "nomark" })}
                    >
                      マークを付けない
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => patch({ noAlcoholPorkNa: !info.noAlcoholPorkNa })}
                  className={`ml-auto inline-flex min-h-10 shrink-0 items-center rounded-lg border px-2.5 py-1 text-xs font-normal transition sm:min-h-0 ${
                    info.noAlcoholPorkNa
                      ? "border-amber-300 bg-amber-50 font-medium text-amber-800 hover:bg-amber-100"
                      : "border-stone-300 bg-white text-stone-500 hover:border-stone-400 hover:text-stone-700"
                  }`}
                  title={
                    info.noAlcoholPorkNa
                      ? "この商品でもNOアルコール・NOポークを決めることにして、必須に戻す"
                      : "揚げサンド以外なので、この確認を必須の数から外す"
                  }
                >
                  {info.noAlcoholPorkNa ? "↩ 必要 に戻す" : "不要"}
                </button>
              </div>
            </Field>
          )}
          {showRequired(!!info.releaseDate) && (
            <Field label="発売日" filled={!!info.releaseDate}>
              <input
                id="f-releaseDate"
                type="date"
                className={inputCls}
                value={info.releaseDate}
                onChange={(e) => patch({ releaseDate: e.target.value })}
              />
            </Field>
          )}
          {showOptional() && (
            <Field label="販売終了日">
              {/* 日付の欄を先に置いて、左の「発売日」と高さを揃える */}
              {info.ongoing ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                  継続販売中 — 販売終了日は設定しません
                </div>
              ) : (
                <input
                  type="date"
                  className={inputCls}
                  value={info.endDate}
                  onChange={(e) => patch({ endDate: e.target.value })}
                />
              )}
              <label className="mt-2 flex items-center gap-2 text-sm text-stone-600">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-amber-600"
                  checked={info.ongoing}
                  onChange={(e) =>
                    patch({ ongoing: e.target.checked, endDate: e.target.checked ? "" : info.endDate })
                  }
                />
                継続販売中（終了日を決めない）
              </label>
            </Field>
          )}
        </div>
        {/* 価格は「標準価格 ＋ 標準と違う店だけの例外」で持つ。
            全店同じ価格なら、今までどおり標準と嘉麻の2つを入れるだけでよい */}
        <div className="grid gap-4 sm:grid-cols-2">
          {showRequired(baseDone) && (
            <PriceBlock
              id="f-priceBase"
              label="販売価格（標準／税込）"
              note="下に足していない店は、この価格で売る"
              filled={baseDone}
              base={info.priceBase}
              uber={info.priceBaseUber}
              notSold={info.priceBaseNotSold}
              notSoldLabel="下に足した店以外では取り扱いなし"
              notSoldNote="下に足した店以外では取り扱いません"
              onBase={(v) => patch({ priceBase: v })}
              onUber={(v) => patch({ priceBaseUber: v })}
              onNotSold={(v) => patch({ priceBaseNotSold: v })}
            />
          )}
          {showRequired(kamaDone) && (
            <StorePriceBlock
              info={info}
              store="kama"
              filled={kamaDone}
              patch={patch}
            />
          )}
          {showOptional() &&
            storeExceptions.map(({ store }) => (
              <StorePriceBlock
                key={store}
                info={info}
                store={store}
                patch={patch}
                onRemove={() => patch({ priceByStore: removeStorePrice(info, store) })}
              />
            ))}
        </div>
        {showOptional() && addableStores.length > 0 && (
          <AddStorePrice
            stores={addableStores}
            onAdd={(store) =>
              patch({
                priceByStore: patchStorePrice(
                  info,
                  store,
                  /* 円以外で入れる店に標準価格を写すと、桁が合わないまま残ってしまう。
                     海外の店は空で足して、現地の金額を入れてもらう */
                  storeMoney(store).symbol === YEN.symbol
                    ? resolveStorePrice(info, store)
                    : emptyStorePrice()
                ),
              })
            }
          />
        )}
        {/* 長い文章は一番下に置く。
            目安は140字。ぴったりで切れると文章が壊れるので、入力そのものは145字まで受ける
            （2026年9月・松尾さんの指示）。140字を超えたら数字を赤くして気付けるようにする */}
        {showOptional() && (
          <Field
            label="Instagram投稿文（日本語・全角140字以内）"
            hint={`${info.instagramPost.length} / 140`}
            hintTone={info.instagramPost.length > 140 ? "danger" : undefined}
          >
            <AutoTextarea
              rows={3}
              maxLength={145}
              value={info.instagramPost}
              onChange={(v) => patch({ instagramPost: v })}
            />
          </Field>
        )}
      </Section>

      <Section
        id="sheet-ingredients"
        active={activeSection === "sheet-ingredients"}
        step={2}
        icon="🥘"
        title="材料（ingredients）"
        progress={`${ing.filled}/${ing.total}`}
        done={ingredientsFilled}
      >
        <p className="text-xs text-stone-400">
          品目ごとに「品名・分量・詳細スペック（商品名/メーカー/原材料/アレルゲン等）」を入れます。
          写真は行ごとに2枚まで（袋の表と裏など）、右の
          <span className="mx-1">📷</span>
          を押して選べます（スマホならその場で撮れます）。
          <kbd className="mx-1 rounded border border-stone-300 bg-stone-50 px-1 text-xs">Tab</kbd>
          で右のセル、最後の行で
          <kbd className="mx-1 rounded border border-stone-300 bg-stone-50 px-1 text-xs">Enter</kbd>
          を押すと行が増えます。
        </p>

        {/* スマホでは1行＝1枚のカードに積み替える（見た目の指定は globals.css の .ing-table） */}
        <div className="-mx-2 px-2 md:overflow-x-auto">
          <table className="ing-table w-full border-collapse text-sm md:min-w-[760px]">
            <thead>
              <tr className="text-left text-xs font-medium text-stone-400">
                <th className="w-8 pb-1" />
                <th className="px-0.5 pb-1">品名（日本語）</th>
                <th className="px-0.5 pb-1">品名（英語）</th>
                <th className="w-24 px-0.5 pb-1">分量</th>
                <th className="px-0.5 pb-1">詳細スペック（任意）</th>
                <th className="w-40 px-0.5 pb-1">写真（2枚まで）</th>
                <th className="w-8 pb-1" />
              </tr>
            </thead>
            <tbody>
              {info.ingredients.map((row, idx) => (
                <tr key={idx} className="group align-top">
                  <td className="ing-no py-1 pr-1 text-center text-xs tabular-nums text-stone-400">
                    <span className="inline-block py-1.5">
                      {idx + 1}
                      <span className="md:hidden">つ目</span>
                    </span>
                  </td>
                  <td className="px-0.5 py-1" data-label="品名（日本語）">
                    <input
                      id={`f-ing-ja-${idx}`}
                      className={cellCls}
                      value={row.nameJa}
                      onChange={(e) => updateIngredient(idx, { nameJa: e.target.value })}
                      onKeyDown={(e) => onIngredientEnter(e, idx, "ja")}
                    />
                  </td>
                  <td className="px-0.5 py-1" data-label="品名（英語）">
                    <input
                      id={`f-ing-en-${idx}`}
                      className={cellCls}
                      value={row.nameEn}
                      onChange={(e) => updateIngredient(idx, { nameEn: e.target.value })}
                      onKeyDown={(e) => onIngredientEnter(e, idx, "en")}
                    />
                  </td>
                  <td className="px-0.5 py-1" data-label="分量">
                    <input
                      id={`f-ing-amount-${idx}`}
                      className={cellCls}
                      value={row.amount}
                      onChange={(e) => updateIngredient(idx, { amount: e.target.value })}
                      onKeyDown={(e) => onIngredientEnter(e, idx, "amount")}
                    />
                  </td>
                  <td className="px-0.5 py-1" data-label="詳細スペック（任意）">
                    <div className="flex items-center gap-1">
                      <input
                        id={`f-ing-spec-${idx}`}
                        className={cellCls}
                        placeholder="任意"
                        value={row.specs[0] ?? ""}
                        onChange={(e) => setFirstSpec(idx, e.target.value)}
                        onKeyDown={(e) => onIngredientEnter(e, idx, "spec")}
                      />
                      <button
                        type="button"
                        title="スペックの行を足す"
                        className="shrink-0 rounded px-1.5 py-1 text-xs text-stone-300 transition hover:bg-stone-50hover:text-amber-700 group-hover:text-stone-400"
                        onClick={() => updateIngredient(idx, { specs: [...row.specs, ""] })}
                      >
                        ＋
                      </button>
                    </div>
                    {row.specs.slice(1).map((s, si) => (
                      <input
                        key={si}
                        className={`${cellCls} mt-1`}
                        value={s}
                        placeholder="任意"
                        onChange={(e) => {
                          const specs = row.specs.map((v, i) => (i === si + 1 ? e.target.value : v));
                          updateIngredient(idx, { specs });
                        }}
                      />
                    ))}
                  </td>
                  <td className="px-0.5 py-1" data-label="写真（2枚まで）">
                    {/* 袋の表と裏など、2枚まで入れられる */}
                    <div className="flex items-start gap-2">
                      <IngredientPhoto
                        productId={selectedProduct.id}
                        index={idx}
                        row={row}
                        slot={1}
                        onChange={(change) => updateIngredient(idx, change)}
                      />
                      <IngredientPhoto
                        productId={selectedProduct.id}
                        index={idx}
                        row={row}
                        slot={2}
                        onChange={(change) => updateIngredient(idx, change)}
                      />
                    </div>
                  </td>
                  <td className="ing-del py-1 pl-1 text-center">
                    <button
                      type="button"
                      title="この行を消す"
                      className="rounded px-2 py-1 text-stone-300 transition hover:bg-red-50 hover:text-red-600 group-hover:text-stone-400"
                      onClick={() => removeIngredient(idx)}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-800 hover:bg-amber-100"
            onClick={addIngredient}
          >
            ＋ 材料を追加
          </button>
          {blankIngredientsRemovable > 0 && (
            <button
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-stone-600 hover:bg-stone-100"
              onClick={removeBlankIngredients}
            >
              空の行を消す（{blankIngredientsRemovable}行）
            </button>
          )}
          {/* 入力用の表のままでは人に渡せないので、渡す形に並べ直して出す */}
          <button
            className="ml-auto rounded-lg border border-stone-800 bg-stone-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-900"
            onClick={() => setSubmitOpen(true)}
          >
            📄 提出シート
          </button>
        </div>
      </Section>

      <Section
        id="sheet-howto"
        active={activeSection === "sheet-howto"}
        step={3}
        icon="👩‍🍳"
        title="作り方（How to make）"
        progress={`${howtoFilled}/2`}
        done={howtoFilled === 2}
      >
        {onlyEmpty ? (
          <p className="text-xs text-stone-400">「未入力だけ表示」がONです。この欄はすべて任意なので隠しています。</p>
        ) : (
          <>
            <p className="text-xs text-stone-400">
              使用材料と手順は別ページで管理する想定です。ここには動画のURLと概要欄文章だけを入れます。
            </p>
            <Field label="作り方動画 YouTube URL">
              <UrlInput
                value={info.howToVideoUrl}
                placeholder="https://youtu.be/..."
                onChange={(v) => patch({ howToVideoUrl: v })}
              />
            </Field>
            <Field label="概要欄文章">
              <AutoTextarea
                rows={2}
                value={info.recipeNotes}
                onChange={(v) => patch({ recipeNotes: v })}
              />
            </Field>
          </>
        )}
      </Section>

      <Section
        id="sheet-visual"
        active={activeSection === "sheet-visual"}
        step={4}
        icon="🖼️"
        title="ビジュアルダウンロード（各サイズ）"
        progress={`${visualFilled}/${visualTotal}`}
        done={visualFilled === visualTotal}
      >
        <p className="text-xs text-stone-400">
          各サイズのデータ置き場（Dropbox / Google Drive など）のリンクを、下の枠に貼って
          <kbd className="mx-1 rounded border border-stone-300 bg-stone-50 px-1 text-xs">Enter</kbd>
          を押すと登録されます。Enterを押さずに他の欄へ移っても登録されるので、貼ったURLが消えることはありません。
          画像そのものは、各枠の「画像を追加」から選んでも登録できます。
        </p>

        {shownVisuals
          .filter((v) =>
            viewingPast
              ? true
              : isRequiredVisualKey(genre, v.key, v)
                ? showRequired(visualFilledOf(v.links))
                : showOptional()
          )
          .map((v) => {
            const required = isRequiredVisualKey(genre, v.key, v);
            /* 「ありません」にしてある枠。押して戻せる */
            const isNa = v.na === true;
            return (
            <div
              key={v.key}
              className={`rounded-lg border p-3 ${
                isNa ? "border-stone-200 bg-stone-50" : "border-stone-200"
              }`}
            >
              <div className="mb-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm font-medium text-stone-600">
                <Dot filled={visualFilledOf(v.links)} optional={!required} />
                <span className={isNa ? "text-stone-400" : ""}>{v.label}</span>
                {v.size && <span className="text-xs font-normal text-stone-400">（{v.size}）</span>}
                {isNa && <span className={badge("neutral", "ml-0.5")}>ありません</span>}
                {/* 必須の数え方は今準備中の回だけを見るので、切り替えもそこだけ */}
                {!viewingPast && (
                  <button
                    type="button"
                    onClick={() => toggleVisualNa(v.key)}
                    className={`ml-auto inline-flex min-h-10 shrink-0 items-center rounded-lg border px-2.5 py-1 text-xs font-normal transition sm:min-h-0 ${
                      isNa
                        ? "border-amber-300 bg-amber-50 font-medium text-amber-800 hover:bg-amber-100"
                        : "border-stone-300 bg-white text-stone-500 hover:border-stone-400 hover:text-stone-700"
                    }`}
                    title={
                      isNa
                        ? "この商品にもこのビジュアルがあることにして、必須に戻す"
                        : "この商品にはこのビジュアルが無いので、必須の数から外す"
                    }
                  >
                    {isNa ? "↩ あります に戻す" : "ありません"}
                  </button>
                )}
              </div>
              {v.links.map((l, li) => (
                <VisualLinkRow
                  key={li}
                  value={l}
                  onChange={(val) => updateVisual(v.key, v.links.map((x, i) => (i === li ? val : x)))}
                  onRemove={() => updateVisual(v.key, v.links.filter((_, i) => i !== li))}
                  /* 鍵なしの住所は「今準備中の回」のぶんだけ。控えの回は出さない */
                  publicUrl={
                    viewingPast || !l.trim()
                      ? undefined
                      : `/v/${selectedProduct.id}/${v.key}${li > 0 ? `?n=${li}` : ""}`
                  }
                />
              ))}
              <div className="flex items-center gap-2">
                <input
                  id={`f-visual-${v.key}`}
                  className="min-w-0 flex-1 rounded-lg border border-dashed border-stone-300 px-3 py-2 text-sm text-stone-500 placeholder:text-stone-400 focus:border-solid focus:border-amber-500 focus:text-stone-800 focus:outline-none"
                  placeholder="URLを貼って Enter（複数まとめて貼ってもOK）"
                  aria-label={`${v.label}のリンクを追加`}
                  onKeyDown={(e) => onVisualPaste(e, v.key, v.links)}
                  onBlur={(e) => commitVisualInput(e.currentTarget, v.key, v.links)}
                />
                {/* リンクを作らなくても、画像そのものを選んで足せるようにする。
                    先にリンクとして登録してから共有保存へ送る（差し替えと同じ順番） */}
                <VisualImageAddButton
                  onAdd={(source, file) => {
                    updateVisual(v.key, [...v.links, source]);
                    void archiveArtwork(source, file).catch(() => {});
                  }}
                />
              </div>
            </div>
            );
          })}
        {!viewingPast && onlyEmpty && visualFilled === visualTotal && (
          <p className="text-xs text-stone-400">必須のビジュアルはすべて入っています。</p>
        )}
      </Section>

      <Section
        id="sheet-sns"
        active={activeSection === "sheet-sns"}
        step={5}
        icon="📣"
        title="紹介文各種（SNS・PR）"
        progress={`${snsFilled}/${SNS_TOTAL}`}
        done={snsFilled === SNS_TOTAL}
      >
        {onlyEmpty ? (
          <p className="text-xs text-stone-400">「未入力だけ表示」がONです。この欄はすべて任意なので隠しています。</p>
        ) : (
          <>
            <Field label="紹介文（日本語）" hint={`${info.descriptionJa.length} 字`}>
              <AutoTextarea
                rows={2}
                value={info.descriptionJa}
                onChange={(v) => patch({ descriptionJa: v })}
              />
            </Field>
            <Field label="英語（紹介文）" hint="担当AIが記入・空欄でOK">
              <AutoTextarea
                rows={2}
                value={info.descriptionEn}
                onChange={(v) => patch({ descriptionEn: v })}
              />
            </Field>
            <Field label="Instagram 投稿文章（本文＋ハッシュタグ）">
              <AutoTextarea
                rows={3}
                value={info.igCaption}
                onChange={(v) => patch({ igCaption: v })}
              />
            </Field>
            <Field label="X（旧Twitter）文章">
              <AutoTextarea
                rows={2}
                value={info.xCaption}
                onChange={(v) => patch({ xCaption: v })}
              />
            </Field>
            <Field label="Threads 文章">
              <AutoTextarea
                rows={2}
                value={info.threadsCaption}
                onChange={(v) => patch({ threadsCaption: v })}
              />
            </Field>
            <Field label="取引先・関係者への一斉メール（件名＋本文）">
              <AutoTextarea
                rows={3}
                value={info.pressEmail}
                onChange={(v) => patch({ pressEmail: v })}
              />
            </Field>
            <Field label="PR TIMES 記事URL">
              <input className={inputCls} value={info.prTimesUrl} onChange={(e) => patch({ prTimesUrl: e.target.value })} />
            </Field>
          </>
        )}
      </Section>

      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <button
          className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium hover:bg-stone-50"
          onClick={copyForExport}
        >
          📋 コピー用に書き出し
        </button>
        <button
          className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium hover:bg-stone-50"
          onClick={() => window.print()}
        >
          🖨 印刷 / PDF保存
        </button>
        <button
          className="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
          onClick={() => {
            if (confirm("この商品の入力をリセットします。よろしいですか？")) {
              resetProductInfo(selectedProduct.id);
            }
          }}
        >
          この商品の入力をリセット
        </button>
        {copyMsg && <span className="text-sm text-emerald-600">{copyMsg}</span>}
      </div>

      <p className="rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-stone-500">
        ※これは「1商品に必要な情報一式」を集めるための入力式の下書きシートです。入力内容は共有データベースに自動保存され、「コピー用に書き出し」でスプレッドシートやメールに貼れます。掲示・入稿・配信・展開の前に、必ずご自身と上長の目でご確認ください。
      </p>

      {submitOpen && (
        <IngredientSubmitSheet
          productName={info.nameJa || selectedProduct.name}
          info={info}
          onClose={() => setSubmitOpen(false)}
        />
      )}
    </div>
  );
}
