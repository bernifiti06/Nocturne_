// Pàgina de diagnòstic: obre /api/estat al navegador per veure si la IA està ben connectada.
// No mostra mai la clau. Pots esborrar aquest fitxer quan tot funcioni.
const MODELS = [process.env.GEMINI_MODEL, 'gemini-3.6-flash', 'gemini-2.5-flash', 'gemini-3.1-flash-lite'].filter(Boolean);

export default async function handler(req, res) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(200).json({
      clau: 'NO CONFIGURADA',
      pista: 'Afegeix GEMINI_API_KEY a les Environment Variables del projecte i fes Redeploy.'
    });
  }

  const resultats = [];
  for (const model of MODELS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Respon només: ok' }] }] })
      });
      const txt = await r.text();
      let resposta;
      try {
        resposta = (JSON.parse(txt)?.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim() || undefined;
      } catch (e) { /* resposta no JSON */ }
      resultats.push({ model, estat: r.status, funciona: r.ok, resposta, error: r.ok ? undefined : txt.slice(0, 200) });
    } catch (e) {
      resultats.push({ model, funciona: false, error: String(e).slice(0, 120) });
    }
  }

  return res.status(200).json({
    clau: 'configurada',
    longitud: apiKey.length,
    comencaPerAIza: apiKey.startsWith('AIza'),
    teEspaisSobrants: apiKey !== apiKey.trim(),
    resultats
  });
}
