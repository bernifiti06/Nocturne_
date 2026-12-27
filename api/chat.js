// Funció serverless de Vercel: s'executa al servidor, així la clau mai és visible al navegador.
// Models de Gemini a provar, per ordre. El model antic "gemini-2.0-flash" ja no existeix
// (Google el va retirar l'1 de juny de 2026), per això les crides fallaven.
const MODELS = [process.env.GEMINI_MODEL, 'gemini-3.6-flash', 'gemini-2.5-flash', 'gemini-3.1-flash-lite'].filter(Boolean);

async function callGemini(apiKey, body) {
  for (const model of MODELS) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(body)
    });
    if (r.ok) return { ok: true, data: await r.json() };
    const txt = (await r.text()).slice(0, 400);
    console.error('Error de Gemini amb el model', model, '→', r.status, txt); // es veu a Vercel → Logs
    // Si el problema és la clau, no té sentit provar altres models
    if (r.status === 401 || r.status === 403 || (r.status === 400 && /api key/i.test(txt))) return { ok: false, keyProblem: true };
  }
  return { ok: false };
}
const textOf = d => (d?.candidates?.[0]?.content?.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('\n').trim();

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Mètode no permès.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Falta configurar la variable d'entorn GEMINI_API_KEY a Vercel." });
  }

  const { messages, diary, lang } = req.body || {};
  const LANGS = { ca: 'català', es: 'castellà', en: 'anglès' };
  const langName = LANGS[lang] || 'català';
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'Falten missatges.' });
  }

  const context = typeof diary === 'string' && diary
    ? `\nContext del diari del son de la persona (usa'l només si és útil): ${diary.slice(0, 300)}`
    : '';

  const systemPrompt = `Ets Nocturne, un acompanyant tranquil per a adolescents que tenen dificultats per dormir. Respon en l'idioma de l'últim missatge de la persona (català, castellà o anglès); si no queda clar, fes servir ${langName}. Fes servir frases curtes (màxim 4) i un to càlid i serè. Parla només de son, descans, relaxació i hàbits nocturns; si et parlen d'un altre tema (política, notícies, deures, feina), redirigeix amb amabilitat cap al descans sense entrar-hi. No diagnostiquis ni donis consells mèdics. Si algú expressa un malestar greu o pensaments de fer-se mal, anima'l amb calidesa a parlar amb un adult de confiança i digues-li que pot trucar al 112 o al 024 (línia d'atenció a la conducta suïcida).${context}`;

  const contents = messages.slice(-20).map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: String(m.content || '').slice(0, 1000) }]
  }));

  try {
    const g = await callGemini(apiKey, { systemInstruction: { parts: [{ text: systemPrompt }] }, contents });
    if (!g.ok) {
      return res.status(502).json({ error: g.keyProblem ? 'La clau GEMINI_API_KEY no és vàlida o ha caducat.' : 'Error contactant amb la IA.' });
    }
    return res.status(200).json({ text: textOf(g.data) });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Error contactant amb la IA.' });
  }
}
