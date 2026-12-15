require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const orders = new Map();

const PREFERRED_MODELS = [
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-20b'
];

const TITLES = {
  tda: '⚡ CHISPAZO DE ARRANQUE',
  oraculo: '🔮 CALMA Y ENFOQUE',
  ficcion: '🎯 RETO DE DOPAMINA',
  ruleta: '🧭 DECISIÓN SIN RODEOS'
};

const TEMPERATURE_BY_MOOD = {
  tda: 0.7,
  oraculo: 0.75,
  ficcion: 0.85,
  ruleta: 0.65
};

const VARIETY_ANGLES = [
  'hidratación rápida y movimiento de hombros',
  'ordenar exactamente 3 objetos visibles en el escritorio',
  'respiración profunda (inhalar 4s, exhalar 6s) y postura',
  'micro-avance de 2 minutos en una tarea pendiente',
  'descanso visual mirando a lo lejos por 30 segundos',
  'escribir en papel una sola prioridad y tachar el resto',
  'estiramiento de espalda y cambio breve de ambiente'
];

const FALLBACKS = {
  tda: `⚡ CHISPAZO DE ARRANQUE
• Cuerpo (30 seg): Ponte de pie, toma un vaso de agua y estira los brazos arriba.
• Mente (2 min): Abre solo una ventana y avanza dos minutos en tu pendiente más corto.
• Cierre: Marca esa micro-victoria como completada antes de mirar el teléfono.`,

  oraculo: `🔮 CALMA Y ENFOQUE
• Perspectiva: Avanzar en pasos pequeños hoy también cuenta como progreso real.
• Suelta esto: Deja de exigirte terminar todo en una sola sesión.
• Ancla física: Apoya ambos pies en el piso y haz tres exhalaciones lentas.`,

  ficcion: `🎯 RETO DE DOPAMINA
• Misión rápida (90 seg): Despeja tres objetos de tu mesa y acomoda tu espacio de trabajo.
• Regla: Hazlo sin revisar notificaciones hasta terminar.
• Recompensa: Tómate cinco minutos de tu música favorita o descanso libre.`,

  ruleta: `🧭 DECISIÓN SIN RODEOS
• Haz esto ahora (30 min): Dedícate exclusivamente a la tarea más sencilla que tengas pendiente.
• Pausa sin culpa: Deja mensajes y redes sociales para cuando suene la alarma.
• Primer paso (10 seg): Abre el archivo o cuaderno y escribe la primera línea.`
};

const BASE_RULES = `
REGLAS OBLIGATORIAS
1. Escribe ÚNICAMENTE en español natural, directo y práctico. Prohibido usar palabras en inglés, árabe u otros idiomas.
2. LENGUAJE 100% NEUTRO: Nunca asumas el género del usuario. Prohibido usar palabras como "señorita", "caballero", "amigo", "amiga", "campeón" o adjetivos con género. Usa verbos directos ("toma", "abre", "respira", "elige").
3. No saludes ni escribas introducciones como "Claro", "Entendido" o "Aquí tienes".
4. Empieza directamente con el título exacto y su emoji.
5. Respeta exactamente el formato: título + 3 viñetas con "- ".
6. Máximo 65 palabras en total. No cortes ninguna oración.
7. Cada viñeta debe aportar un beneficio físico o mental concreto y accionable.
8. Nunca menciones semillas, números internos ni porcentajes en el texto final.
`;

const MODE_PROMPTS = {
  tda: (chaos, angle) => `Eres un coach práctico especializado en TDA y parálisis ejecutiva.
Nivel de saturación: ${chaos}%. Enfoque sugerido: ${angle}.
Genera una micro-misión de cuerpo y mente para romper el bloqueo.
Usa EXACTAMENTE este formato:

⚡ CHISPAZO DE ARRANQUE
- Cuerpo (30 seg): [1 acción física concreta para activar energía o regular el sistema nervioso]
- Mente (2 min): [1 micro-acción mental o digital de fricción cero para empezar]
- Cierre: [1 gesto breve de cierre o micro-recompensa]`,

  oraculo: (chaos, angle) => `Eres un guía sereno y práctico para mentes saturadas.
Nivel de saturación: ${chaos}%. Enfoque sugerido: ${angle}.
Entrega claridad mental sin sermones ni frases cliché.
Usa EXACTAMENTE este formato:

🔮 CALMA Y ENFOQUE
- Perspectiva: [1 verdad breve y realista sobre avanzar al propio ritmo]
- Suelta esto: [1 exigencia innecesaria que se puede soltar hoy]
- Ancla física: [1 ejercicio corporal de 20 segundos para bajar tensión]`,

  ficcion: (chaos, angle) => `Eres un diseñador de retos rápidos de dopamina sana para personas con TDA.
Nivel de saturación: ${chaos}%. Enfoque sugerido: ${angle}.
Crea un desafío físico o ambiental breve y divertido en el mundo real.
Usa EXACTAMENTE este formato:

🎯 RETO DE DOPAMINA
- Misión rápida (90 seg): [1 reto físico o de orden concreto en el entorno inmediato]
- Regla: [1 límite claro que lo haga fácil y entretenido]
- Recompensa: [1 descanso o gusto saludable inmediato al completarlo]`,

  ruleta: (chaos, angle) => `El usuario tiene fatiga de decisión (saturación: ${chaos}%). Enfoque sugerido: ${angle}.
Toma una decisión firme, saludable y sin rodeos por el usuario. No des opciones alternativas.
Usa EXACTAMENTE este formato:

🧭 DECISIÓN SIN RODEOS
- Haz esto ahora (30 min): [1 actividad concreta física, creativa o de enfoque]
- Pausa sin culpa: [qué posponer durante este bloque]
- Primer paso (10 seg): [la acción física mínima para arrancar ya]`
};

function generateNumRef() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function clampChaos(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 50;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function cleanModelOutput(text) {
  return String(text || '')
    .replace(/<think[\s\S]*?<\/think>/gi, '')
    .replace(/^```(?:markdown|txt)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .replace(/\r/g, '')
    .replace(/^\s*[-*•]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function isValidTicket(text, mood) {
  if (!text || /[\u0600-\u06FF\u0400-\u04FF\u4E00-\u9FFF]/.test(text)) return false;
  if (/señorita|caballero|semilla/i.test(text)) return false;

  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const title = TITLES[mood];
  const bulletCount = lines.filter((l) => l.startsWith('•')).length;
  const wordCount = text.split(/\s+/).filter(Boolean).length;

  return Boolean(title) && lines[0]?.includes(title) && bulletCount === 3 && wordCount <= 95;
}

async function generateArcaneContent(mood, chaosLevel) {
  const apiKey = (process.env.GROQ_API_KEY || '').trim();
  const safeMood = MODE_PROMPTS[mood] ? mood : 'tda';
  const chaos = clampChaos(chaosLevel);

  if (!apiKey || apiKey.includes('pega_aqui')) {
    return FALLBACKS[safeMood];
  }

  const angle = VARIETY_ANGLES[Math.floor(Math.random() * VARIETY_ANGLES.length)];
  const systemPrompt = `${MODE_PROMPTS[safeMood](chaos, angle)}\n\n${BASE_RULES}`;
  const userPrompt = `Genera un ticket nuevo y práctico ahora. Modo: ${safeMood}.`;

  for (const model of PREFERRED_MODELS) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 9000);

    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ],
          temperature: TEMPERATURE_BY_MOOD[safeMood],
          max_tokens: 850
        })
      });

      if (!response.ok) continue;

      const data = await response.json();
      const cleaned = cleanModelOutput(data.choices?.[0]?.message?.content);

      if (cleaned && isValidTicket(cleaned, safeMood)) {
        console.log(`✅ Ticket válido generado con ${model}`);
        return cleaned;
      }
    } catch (error) {
      console.error(`Error con ${model}:`, error.message);
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return FALLBACKS[safeMood];
}

async function fulfillOrder(numRef, paymentMeta = {}) {
  const order = orders.get(numRef);
  if (!order) return null;
  if (order.status === 'paid') return order;

  order.status = 'paid';
  order.paidAt = new Date().toISOString();
  order.transactionId = paymentMeta.transactionId || `TXN-${Date.now()}`;
  order.codiQrId = paymentMeta.codiQrId || null;
  order.isGolden = Math.random() < 0.15;
  order.ticketText = await generateArcaneContent(order.mood, order.chaosLevel);

  orders.set(numRef, order);
  return order;
}

app.post('/api/create-charge', async (req, res) => {
  try {
    const { mood = 'tda', chaosLevel = 50, amount = 0.01 } = req.body;
    const numRef = generateNumRef();
    const numericAmount = Number(amount) || 0.01;

    const orderData = {
      numRef,
      mood,
      chaosLevel: clampChaos(chaosLevel),
      amount: numericAmount,
      status: 'pending',
      createdAt: new Date().toISOString(),
      ticketText: null,
      transactionId: null,
      isGolden: false
    };

    const peyKey = (process.env.PEY_API_KEY || '').trim();

    if (peyKey && !peyKey.includes('pega_aqui') && peyKey !== 'DEMO') {
      try {
        const peyResponse = await fetch('https://api.pey.mx/codi/qr', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${peyKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            amount: numericAmount,
            concept: `Ticket Arcano ${mood.toUpperCase()}`,
            expiration: 600,
            numRef
          })
        });

        const peyData = await peyResponse.json();

        if (peyResponse.ok) {
          const qrPayload =
            peyData.qr ||
            peyData.qrCode ||
            peyData.qrImage ||
            peyData.qrString ||
            peyData.payload ||
            peyData.data?.qr ||
            peyData.data?.qrCode ||
            peyData.data?.qrImage ||
            JSON.stringify(peyData);

          orders.set(numRef, orderData);
          return res.json({
            mode: 'live',
            numRef,
            amount: numericAmount,
            qrPayload
          });
        }
      } catch (netErr) {
        console.warn('Error de red con Pey:', netErr.message);
      }
    }

    orders.set(numRef, orderData);
    return res.json({
      mode: 'sandbox',
      numRef,
      amount: numericAmount,
      qrPayload: `CODI-MIMICO-ANDANTE://pay?ref=${numRef}&amount=${numericAmount}&mood=${mood}`
    });
  } catch (error) {
    console.error('Error en /api/create-charge:', error);
    res.status(500).json({ error: 'Error interno creando el cobro CoDi' });
  }
});

app.post('/api/webhook/pey', async (req, res) => {
  try {
    const event = req.body;
    if (event.type === 'codi.qr.payment_received' && event.numRef) {
      await fulfillOrder(String(event.numRef), {
        transactionId: event.transactionId,
        codiQrId: event.codiQrId
      });
    }
    res.status(200).json({ received: true });
  } catch (error) {
    res.status(500).json({ error: 'Webhook error' });
  }
});

app.get('/api/order-status/:numRef', (req, res) => {
  const order = orders.get(req.params.numRef);
  if (!order) return res.status(404).json({ error: 'Orden no encontrada' });
  res.json(order);
});

app.post('/api/simulate-pay/:numRef', async (req, res) => {
  const order = await fulfillOrder(req.params.numRef, {
    transactionId: `PEY-${Math.random().toString(36).substring(2, 9).toUpperCase()}`
  });
  if (!order) return res.status(404).json({ error: 'Orden no encontrada' });
  res.json(order);
});

app.listen(PORT, () => {
  console.log(`⚡ Ticket Arcano (Mímico Andante) activo en http://localhost:${PORT}`);
});