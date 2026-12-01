import {createHash} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {privateLibrary,libraryConfigured} from '../../../../lib/overseas/serverLibrary';
import {artworkPath,artworkSource,validateArtwork,ArtworkManifest} from '../../../../lib/artworkTypes';
import {VISUAL_DOWNLOAD_DEFS} from '../../../../lib/productInfo';

/* ------------------------------------------------------------------ *
 * 鍵なしで画像を取り出せる住所（2026年12月）
 *
 * PR TIMES の編集画面など、**このアプリの外**から商品のビジュアルを
 * そのまま取り込めるようにするための入口。
 *
 *   /v/<商品ID>/<ビジュアルの種類>        … 1枚目
 *   /v/<商品ID>/<ビジュアルの種類>?n=1    … 2枚目（複数登録しているとき）
 *
 * 決めごと（ここを緩めないこと）
 * - **出すのはビジュアルだけ。** 種類は `VISUAL_DOWNLOAD_DEFS` にある名前だけを受ける。
 *   材料の写真・レシピ・作り方・仕入先・価格・紹介文は、この道からは一切出ない。
 * - **元の大きさのまま返す。** 一覧用の小さい画像（preview）は使わない。
 *   PR TIMES は横1,950px前後を求めるため、縮小すると使えない。
 * - **読み出しだけ。** 保存されている画像を消したり書き換えたりしない。
 * - 外の画面から読めるように `Access-Control-Allow-Origin: *` を付ける。
 * ------------------------------------------------------------------ */

export const runtime='nodejs';
export const dynamic='force-dynamic';

const CORS={
  'Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Methods':'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers':'*',
  'Access-Control-Expose-Headers':'Content-Length, Content-Type',
  'Timing-Allow-Origin':'*',
};
const fail=(message:string,status:number)=>
  Response.json({error:message},{status,headers:{...CORS,'Cache-Control':'no-store'}});

const EXT:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};

export async function OPTIONS(){return new Response(null,{status:204,headers:CORS});}

type Group={key?:unknown;links?:unknown};

/** 今の回 → 控えの回（新しい順）の順に、その種類のリンクを探す */
function findLink(data:Record<string,unknown>,key:string,index:number):string|null{
  const sets:unknown[]=[data.visualDownloads,...(Array.isArray(data.runs)?data.runs.map(r=>(r as {visuals?:unknown}).visuals):[])];
  for(const set of sets){
    if(!Array.isArray(set))continue;
    const group=(set as Group[]).find(g=>g&&g.key===key);
    const links=group&&Array.isArray(group.links)?group.links.filter((v):v is string=>typeof v==='string'&&!!v.trim()):[];
    if(links.length>index)return links[index].trim();
  }
  return null;
}

export async function GET(request:Request,context:{params:Promise<{product:string;key:string}>}){
  try{
    const {product,key}=await context.params;
    if(!/^[A-Za-z0-9_-]{1,64}$/.test(product))return fail('商品の番号を確認してください。',400);
    if(!VISUAL_DOWNLOAD_DEFS.some(d=>d.key===key))
      return fail(`「${key}」というビジュアルの種類はありません。`,404);

    const raw=new URL(request.url).searchParams.get('n')??'0';
    const index=/^\d{1,2}$/.test(raw)?Number(raw):-1;
    if(index<0||index>19)return fail('何枚目かの指定を確認してください。',400);

    if(!process.env.NEXT_PUBLIC_SUPABASE_URL||!process.env.SUPABASE_SERVICE_ROLE_KEY)
      return fail('保管場所が設定されていません。',503);
    const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,
      {auth:{persistSession:false,autoRefreshToken:false}});
    /* 取り出すのはこの1商品の中身だけ。使うのは visualDownloads / runs[].visuals のみ */
    const {data,error}=await db.from('product_info').select('data').eq('product_id',product).maybeSingle();
    if(error)return fail('商品の情報を読み込めませんでした。',502);
    if(!data?.data)return fail('その商品はありません。',404);

    const link=findLink(data.data as Record<string,unknown>,key,index);
    if(!link)return fail('そのビジュアルは登録されていません。',404);

    /* ① アプリ自身に置いてある画像（/visuals/...）はそのまま返す */
    if(link.startsWith('/')){
      if(!/^\/visuals\/[\w.-]+$/.test(link))return fail('この置き場所からは取り出せません。',404);
      const inside=await fetch(new URL(link,request.url),{cache:'no-store'});
      if(!inside.ok){await inside.body?.cancel();return fail('画像が見つかりません。',404);}
      const mime=(inside.headers.get('content-type')??'').split(';')[0].toLowerCase();
      if(!EXT[mime]){await inside.body?.cancel();return fail('画像ではありません。',404);}
      return new Response(inside.body,{headers:{
        ...CORS,'Content-Type':mime,'Cache-Control':'public, max-age=600',
        'Content-Disposition':`inline; filename="${product}_${key}.${EXT[mime]}"`,
      }});
    }

    /* ② 外の置き場所（Dropbox・Googleドライブなど）は、
          アプリに保存してある元画像を返す。保存されていなければ出せない */
    const source=artworkSource(link);
    if(!source)return fail('画像のリンクを確認してください。',404);
    if(!libraryConfigured())return fail('画像の保存先が設定されていません。',503);
    const store=await privateLibrary();
    const id=createHash('sha256').update(source).digest('hex');
    const indexFile=await store.download(`artwork/index/${id}.json`);
    if(indexFile.error||!indexFile.data)
      return fail('この画像はまだアプリに保存されていません。商品のシート画面でその画像を開くと保存されます。',404);
    let manifest:ArtworkManifest;
    try{manifest=validateArtwork(JSON.parse(await indexFile.data.text()));}
    catch{return fail('保存した画像の情報を確認できませんでした。',502);}

    /* 元の大きさのまま返す（preview は使わない） */
    const parts:Uint8Array[]=[];
    for(let i=0;i<manifest.parts.length;i++){
      const part=await store.download(artworkPath(manifest.id,i));
      if(part.error||!part.data)return fail('保存した画像を読み出せませんでした。',502);
      parts.push(new Uint8Array(await part.data.arrayBuffer()));
    }
    const total=parts.reduce((n,p)=>n+p.length,0);
    if(total!==manifest.size)return fail('保存した画像の大きさが一致しません。',502);
    const bytes=new Uint8Array(total);
    let at=0;for(const p of parts){bytes.set(p,at);at+=p.length;}

    return new Response(bytes,{headers:{
      ...CORS,
      'Content-Type':manifest.mime,
      'Content-Length':String(total),
      'Cache-Control':'public, max-age=600',
      'Content-Disposition':`inline; filename="${product}_${key}.${EXT[manifest.mime]??'img'}"`,
    }});
  }catch(e){
    return fail(e instanceof Error?e.message:'画像を取り出せませんでした。',502);
  }
}
