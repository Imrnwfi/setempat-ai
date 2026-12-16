// Penghubung kecil antara Setempat dengan Cloudflare Workers AI, dipasang dalam akaun Cloudflare pengguna sendiri.
// Ia menterjemah arahan Melayu, menjana satu gambar, dan tidak menyimpan apa-apa.
const ASAL = 'https://imrnwfi.github.io';
const SAIZ = { '1:1': [1024, 1024], '16:9': [1344, 768], '9:16': [768, 1344], '4:5': [896, 1120] };
const tajuk = { 'Access-Control-Allow-Origin': ASAL, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' };
const ralat = (kod, status) => Response.json({ ralat: kod }, { status, headers: tajuk });

async function samaKunci(a, b) {
  const h = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  return x.reduce((j, v, i) => j | (v ^ y[i]), 0) === 0;
}
async function terjemah(ai, arahan) {
  try {
    const r = await ai.run('@cf/meta/llama-3.1-8b-instruct-fp8', {
      max_tokens: 160,
      messages: [
        { role: 'system', content: 'Rewrite the user\'s image idea (Malay or English) as one vivid English image description under 60 words. Keep every object and any quoted words they mention. Never add people, text, logos or brands they did not ask for. Output only the description.' },
        { role: 'user', content: arahan },
      ],
    });
    return String(r.response || '').trim() || arahan;
  } catch { return arahan; }
}
async function jana(ai, prompt, [width, height]) {
  try {
    const f = new FormData(); f.append('prompt', prompt); f.append('width', String(width)); f.append('height', String(height));
    const r = new Response(f);
    return (await ai.run('@cf/black-forest-labs/flux-2-klein-4b', { multipart: { body: r.body, contentType: r.headers.get('content-type') } })).image;
  } catch (e) {
    if (kuota(e)) throw e;
    return (await ai.run('@cf/black-forest-labs/flux-1-schnell', { prompt: prompt.slice(0, 2048), steps: 4 })).image; // model sandaran, gambar segi empat sama
  }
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
    const arahan = String(d?.arahan || '').trim().slice(0, 500); if (!arahan) return ralat('arahan', 400);
    try {
      const prompt = await terjemah(env.AI, arahan);
      const gambar = await jana(env.AI, prompt, Object.hasOwn(SAIZ, d.saiz) ? SAIZ[d.saiz] : SAIZ['1:1']);
      const b = Uint8Array.from(atob(gambar), (c) => c.charCodeAt(0));
      return new Response(b, { headers: { ...tajuk, 'Content-Type': b[0] === 0x89 ? 'image/png' : 'image/jpeg', 'Cache-Control': 'no-store' } });
    } catch (e) { console.error(e); return kuota(e) ? ralat('kuota', 429) : ralat('model', 502); }
  },
};
