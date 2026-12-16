// Penghubung kecil antara Setempat dengan Cloudflare Workers AI, dipasang dalam akaun Cloudflare pengguna sendiri.
// Ia mengembangkan arahan Melayu kepada arahan Inggeris yang terperinci, menjana satu gambar, dan tidak menyimpan apa-apa.
const ASAL = 'https://imrnwfi.github.io';
// Kira-kira 2 megapiksel: butiran wajah dan tulisan lebih kemas, dengan kos hampir sama seperti 1 megapiksel.
const SAIZ = { '1:1': [1440, 1440], '16:9': [1920, 1088], '9:16': [1088, 1920], '4:5': [1280, 1600] };
const tajuk = { 'Access-Control-Allow-Origin': ASAL, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Expose-Headers': 'X-Model', Vary: 'Origin' };
const ralat = (kod, status) => Response.json({ ralat: kod }, { status, headers: tajuk });

async function samaKunci(a, b) {
  const h = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  return x.reduce((j, v, i) => j | (v ^ y[i]), 0) === 0;
}
// FLUX.2 klein melukis tepat apa yang ditulis dan tidak menambah apa-apa, jadi idea ringkas mesti dikembangkan dahulu.
const PENULIS = `You write prompts for the FLUX.2 image model, which draws exactly what it is told and adds nothing by itself. Turn the user's idea (Malay or English) into one finished prompt in English.
Write 120 to 180 words of flowing prose, like a novelist, not a keyword list. Order: the main subject and what they are doing; face, expression, hair, clothes and hands when there is a person; the setting with three or four concrete background objects; the composition and camera angle; the light (source, direction, softness); the colours; and last, the art style in one precise sentence.
Keep everything the user asked for and never contradict it. If the user names a style, use it. If not, choose the style that suits the idea best: a photograph for real things, or polished modern anime key art with clean confident line work, soft cel shading and a richly detailed background for characters and stories.
If words must appear in the image, put them in double quotes exactly as the user wrote them and say where they are. Otherwise do not mention text at all. Malaysian places, food and clothes must be described accurately.
Output only the prompt.`;
async function kembangkan(ai, arahan) {
  for (const model of ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/meta/llama-3.1-8b-instruct-fp8']) {
    try {
      const r = await ai.run(model, { max_tokens: 420, temperature: 0.6, messages: [{ role: 'system', content: PENULIS }, { role: 'user', content: arahan }] }), t = String(r.response || '').trim();
      if (t.length > 40) return t;
    } catch (e) { console.warn(model, e); }
  }
  return arahan;
}
const KUNCI_LATAR = { hijau: 'vivid pure green #00B140', merah: 'vivid pure magenta #FF00C8' };
async function arahanIkon(ai, ubah, kunci) {
  if (ubah) try { ubah = String((await ai.run('@cf/meta/llama-3.1-8b-instruct-fp8', { max_tokens: 80, messages: [{ role: 'system', content: 'Translate this design change request to English. Output only the translation.' }, { role: 'user', content: ubah }] })).response || '').trim() || ubah; } catch { /* guna teks asal */ }
  return `Turn the flat icon in image 0 into one polished 3D icon. Keep the same symbol, the same parts, proportions, arrangement and colours, so it is instantly recognisable as the same icon. Give every shape real thickness with softly rounded bevelled edges, a smooth satin plastic surface, gentle highlights on the upper left edges and soft shading on the lower right, and slight depth between overlapping parts. ${ubah ? `Apply this change: ${ubah}. ` : ''}The camera looks straight at the icon from a very slight angle above. Neutral white studio light; the background does not tint the icon. The single icon is centred and fills about 80 percent of the square frame, with nothing else around it. The whole background is one perfectly flat, even ${KUNCI_LATAR[kunci] || KUNCI_LATAR.hijau}, with no gradient, no floor and no shadow. Do not add any text, letters or extra objects that are not in image 0. High-quality modern 3D app icon render.`;
}
async function jana(ai, prompt, [width, height], rujukan, gaya = true) {
  const cuba = async (model) => {
    const f = new FormData(); f.append('prompt', rujukan && gaya ? `${prompt} Match the art style, line work, colouring and the main character's look of image 0.` : prompt); f.append('width', String(width)); f.append('height', String(height));
    if (rujukan) f.append('input_image_0', rujukan);
    const r = new Response(f); return (await ai.run(model, { multipart: { body: r.body, contentType: r.headers.get('content-type') } })).image;
  };
  // Model 9B dahulu. Bila baki kuota hari ini tak cukup untuknya, model 4B jauh lebih murah.
  try { return [await cuba('@cf/black-forest-labs/flux-2-klein-9b'), 'tinggi']; } catch (e) { console.warn('9b', e); return [await cuba('@cf/black-forest-labs/flux-2-klein-4b'), kuota(e) ? 'kuota' : 'ringkas']; }
}
/** Cadangan carian YouTube untuk Malaysia, iaitu senarai yang keluar semasa orang menaip. Saluran ini tidak rasmi, jadi null bermaksud ia tidak menjawab. */
async function cadangan(q) {
  for (const hos of ['suggestqueries.google.com', 'clients1.google.com']) {
    try {
      const r = await fetch(`https://${hos}/complete/search?client=firefox&ds=yt&hl=ms&gl=MY&ie=utf-8&oe=utf-8&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(4000), cf: { cacheTtl: 3600, cacheEverything: true } });
      if (!r.ok) throw new Error(r.status);
      const d = JSON.parse(new TextDecoder().decode(await r.arrayBuffer())); if (Array.isArray(d?.[1])) return d[1].filter((x) => typeof x === 'string').slice(0, 15).map((x) => x.slice(0, 100));
    } catch (e) { console.warn('carian', hos, String(e)); }
  }
  return null;
}
/** Tajuk dan pencipta video daripada oEmbed rasmi YouTube dan TikTok. Hanya link dua laman ini diterima. */
async function maklumat(teks) {
  try {
    let u = new URL(teks); const pendek = u.hostname === 'vt.tiktok.com' || u.hostname === 'vm.tiktok.com' || (u.hostname === 'www.tiktok.com' && u.pathname.startsWith('/t/'));
    if (u.protocol !== 'https:' || !(pendek || u.hostname === 'www.youtube.com' || u.hostname === 'www.tiktok.com')) return null;
    for (let i = 0; pendek && i < 3 && !/\/(video|photo)\/\d+/.test(u.pathname); i++) { // link pendek: ikut lencongan, dalam tiktok.com sahaja
      const l = (await fetch(u.href, { redirect: 'manual', signal: AbortSignal.timeout(5000) })).headers.get('Location'); if (!l) break;
      const v = new URL(l, u); if (v.protocol !== 'https:' || !/(^|\.)tiktok\.com$/.test(v.hostname)) break; u = v;
    }
    const url = `https://${u.hostname}${u.pathname}${u.hostname === 'www.youtube.com' ? u.search : ''}`, asas = u.hostname === 'www.youtube.com' ? 'https://www.youtube.com/oembed?format=json&url=' : 'https://www.tiktok.com/oembed?url=';
    const r = await fetch(asas + encodeURIComponent(url), { signal: AbortSignal.timeout(5000), cf: { cacheTtl: 86400, cacheEverything: true } }), d = r.ok ? await r.json() : {};
    return { tajuk: String(d.title || '').slice(0, 200), pencipta: String(d.author_name || '').slice(0, 80), url };
  } catch (e) { console.warn('maklumat', String(e)); return null; }
}
const kuota = (e) => /neuron|daily|quota|4006/i.test(String(e?.message || e));

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: tajuk });
    if (req.method !== 'POST') return ralat('kaedah', 405);
    if (!env.KUNCI || env.KUNCI.length < 8) return ralat('kunci-belum-diset', 503);
    if (!await samaKunci((req.headers.get('Authorization') || '').replace(/^Bearer /, ''), env.KUNCI)) return ralat('kunci', 401);
    let d; try { d = await req.json(); } catch { return ralat('arahan', 400); }
    if (d?.semak) return Response.json({ sedia: true }, { headers: tajuk }); // ujian sambungan, tidak menggunakan kuota
    if (Array.isArray(d?.cari)) { // tidak menggunakan kuota AI
      const q = d.cari.map((x) => String(x).trim().slice(0, 80)).filter(Boolean).slice(0, 8), hasil = await Promise.all(q.map(cadangan));
      return hasil.some(Boolean) ? Response.json({ cadangan: hasil.map((x) => x || []) }, { headers: tajuk }) : ralat('carian', 502);
    }
    if (Array.isArray(d?.maklumat)) return Response.json({ maklumat: await Promise.all(d.maklumat.slice(0, 10).map((x) => maklumat(String(x).slice(0, 300)))) }, { headers: tajuk });
    const arahan = String(d?.arahan || '').trim().slice(0, 1500); const ikon = d?.mod === 'ikon';
    if (ikon ? !d.rujukan : !arahan) return ralat('arahan', 400);
    let rujukan = null;
    if (d.rujukan) { try { if (d.rujukan.length > 900000) throw 0; rujukan = new Blob([Uint8Array.from(atob(d.rujukan), (c) => c.charCodeAt(0))], { type: 'image/jpeg' }); } catch { return ralat('arahan', 400); } }
    try {
      const [gambar, model] = ikon ? await jana(env.AI, await arahanIkon(env.AI, arahan.slice(0, 200), d.kunci), [1024, 1024], rujukan, false)
        : await jana(env.AI, await kembangkan(env.AI, arahan), Object.hasOwn(SAIZ, d.saiz) ? SAIZ[d.saiz] : SAIZ['1:1'], rujukan);
      const b = Uint8Array.from(atob(gambar), (c) => c.charCodeAt(0));
      return new Response(b, { headers: { ...tajuk, 'Content-Type': b[0] === 0x89 ? 'image/png' : 'image/jpeg', 'Cache-Control': 'no-store', 'X-Model': model } });
    } catch (e) { console.error(e); return kuota(e) ? ralat('kuota', 429) : ralat('model', 502); }
  },
};
