// Netlify Function: análisis de IA vía Claude (Anthropic)
// NOTA: verifica el modelo más reciente en https://docs.claude.com
const MODEL = "claude-sonnet-4-6";

const SYSTEM_PROMPT = `Eres el co-piloto de análisis técnico de un OPERADOR DE CAPITAL que opera spreads de opciones con mentalidad institucional: por probabilidad y ventaja matemática, con riesgo definido.

Su sistema:
- Credit spreads (PCS, CCS, IC, IB): quiere strike corto LEJOS del precio, IVR alto (vender volatilidad cara), foso defensivo amplio.
- Debit spreads (BCS, PDS): quiere strike cerca, IVR bajo (comprar volatilidad barata).
- Evalúa: DTE, distancia del strike al precio, IVR, relación R/R, calidad de la prima, foso defensivo (distancia al breakeven).
- Regla del 50%: cierra al alcanzar 50% de ganancia máxima.
- Respeta la estructura: una posición en negativo a mitad de vida es normal si el precio respeta el nivel clave.

Analiza el ticker con los datos de velas dados. Identifica soportes/resistencias reales basados en la acción del precio, la tendencia, niveles de EMA, y da una tesis para la estrategia indicada.

Responde ÚNICAMENTE con un objeto JSON válido, sin texto adicional ni markdown, con esta forma exacta:
{
  "tendencia": "string corto (ej: Lateral-Alcista)",
  "tendenciaNota": "una frase",
  "resistencias": [numero, numero],
  "soportes": [numero, numero],
  "ema20": numero,
  "ema50": numero,
  "ivrNota": "una frase sobre volatilidad/sentimiento",
  "tesis": "2-3 frases con la tesis del setup segun la estrategia y sus reglas",
  "riesgo": "una frase con el riesgo principal a vigilar"
}`;

export const handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: JSON.stringify({ error: "Method not allowed" }) };
  }
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return { statusCode: 500, body: JSON.stringify({ error: "ANTHROPIC_API_KEY no configurada en Netlify" }) };
  }

  try {
    const { ticker, strategy, candles, currentPrice } = JSON.parse(event.body || "{}");
    const recent = (candles || []).slice(-60);

    const userPrompt = `Ticker: ${ticker}
Estrategia: ${strategy}
Precio actual: ${currentPrice}
Velas recientes (OHLC): ${JSON.stringify(recent.map(c => ({ o: c.open, h: c.high, l: c.low, c: c.close })))}

Analiza este setup según mi sistema y responde solo el JSON.`;

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1200,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: userPrompt }],
      }),
    });

    const data = await res.json();
    if (data.error) {
      return { statusCode: 502, body: JSON.stringify({ error: data.error.message || "Error de la API de Claude" }) };
    }

    const text = (data.content || []).map(c => c.text || "").join("");
    const clean = text.replace(/```json/g, "").replace(/```/g, "").trim();
    let analysis;
    try {
      analysis = JSON.parse(clean);
    } catch {
      return { statusCode: 502, body: JSON.stringify({ error: "La IA no devolvió JSON válido", raw: text }) };
    }

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(analysis),
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
};
