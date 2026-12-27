// Funció serverless de Vercel per crear la rutina nocturna.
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
    return res.status(405).json({ valid: false, reason: 'Mètode no permès.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ valid: false, reason: "Falta configurar la variable d'entorn GEMINI_API_KEY a Vercel." });
  }

  const { habits, sopar, dormir, diary, lang } = req.body || {};
  const LANGS = { ca: 'català', es: 'castellà', en: 'anglès' };
  const langName = LANGS[lang] || 'català';
  if (!habits || !sopar || !dormir) {
    return res.status(400).json({ valid: false, reason: 'Falten dades.' });
  }

  const context = typeof diary === 'string' && diary ? `\nDiari del son: ${diary.slice(0, 300)}` : '';

  const prompt = `Ets un planificador de rutines nocturnes per a adolescents. Primer valida el text de "dificultats": si no té cap relació amb la son, les pantalles o les rutines de nit (és aleatori, ofensiu o d'un altre tema), respon NOMÉS amb aquest JSON: {"valid": false, "reason": "motiu breu i amable en ${langName}"}. Si és vàlid, crea una rutina pas a pas des d'uns 90 minuts abans de l'hora de dormir fins a l'hora de dormir, en trams de 15 a 30 minuts, tenint en compte l'hora de sopar i corregint les dificultats esmentades (i el diari del son si hi ha dades). Redacta cada activitat en ${langName}, en una frase curta. Respon NOMÉS amb aquest JSON, sense marques de codi: {"valid": true, "plan": [{"hora": "21:30", "activitat": "text breu"}]}

Hora de sopar: ${String(sopar).slice(0, 5)}. Hora de dormir: ${String(dormir).slice(0, 5)}. Dificultats: ${String(habits).slice(0, 500)}${context}`;

  try {
    const g = await callGemini(apiKey, { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } });
    if (!g.ok) {
      return res.status(502).json({ valid: false, reason: g.keyProblem ? 'La clau GEMINI_API_KEY no és vàlida o ha caducat.' : 'Error contactant amb la IA.' });
    }
    const raw = textOf(g.data).replace(/```json|```/g, '').trim() || '{}';
    return res.status(200).json(JSON.parse(raw));
  } catch (err) {
    console.error(err);
    return res.status(500).json({ valid: false, reason: 'Error creant la rutina.' });
  }
}
