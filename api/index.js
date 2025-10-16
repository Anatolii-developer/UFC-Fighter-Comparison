import 'dotenv/config';                // ← грузим .env
import Fastify from 'fastify';
import cors from '@fastify/cors';
import Groq from 'groq-sdk';
import fighters from './fighters.json' with { type: 'json' }; // без deprecated assert

const app = Fastify({ logger: true });
await app.register(cors, { origin: true });

const groq = process.env.GROQ_API_KEY ? new Groq({ apiKey: process.env.GROQ_API_KEY }) : null;

// список бойцов
app.get('/fighters', async () => fighters);

app.get('/diag/groq', async (req, reply) => {
  try {
    if (!groq || !process.env.GROQ_API_KEY) {
      return reply.code(500).send({ ok: false, reason: 'NO_KEY' });
    }
    const r = await groq.chat.completions.create({
     model: 'llama-3.3-70b-versatile',
      messages: [{ role: 'user', content: 'ping' }]
    });
    return { ok: true, sample: r.choices?.[0]?.message?.content?.slice(0, 40) ?? null };
  } catch (err) {
    return reply.code(500).send({ ok: false, error: String(err) });
  }
});
// простая функция фичей
function features(a, b) {
  const reach_diff  = (a.reach_in - b.reach_in) / 10;
  const height_diff = (a.height_cm - b.height_cm) / 20;
  const strike_edge = (a.slpm - a.sapm) - (b.slpm - b.sapm);
  const acc_def     = (a.str_acc + a.str_def) - (b.str_acc + b.str_def);
  const wrestle     = (a.td_avg * 0.6 + a.td_acc * 0.4) - (b.td_avg * 0.6 + b.td_acc * 0.4);
  const tdd_edge    = a.td_def - b.td_def;
  const sub_edge    = a.sub_avg - b.sub_avg;
  const cardio      = a.dec_winrate - b.dec_winrate;
  const form        = a.recent_wr - b.recent_wr;
  const age_penalty = (b.age > 35 ? 0.1 : 0) - (a.age > 35 ? 0.1 : 0);

  const z =
    0.6*reach_diff + 0.4*height_diff + 1.2*strike_edge + 0.8*acc_def +
    1.0*wrestle + 0.5*tdd_edge + 0.4*sub_edge + 0.7*cardio + 0.6*form + 0.5*age_penalty;

  const pA = 1 / (1 + Math.exp(-z));
  return { pA, parts:{ reach_diff, height_diff, strike_edge, acc_def, wrestle, tdd_edge, sub_edge, cardio, form, age_penalty } };
}

async function getAnalysisWithFallback(prompt, app) {
  if (groq) {
    try {
      const res = await groq.chat.completions.create({
        model: 'llama-3.3-70b-versatile',
        temperature: 0.5,
        max_tokens: 320, // ← чтобы точно пришёл текст
       messages: [
  { role: 'system', content: 'You are an MMA analyst. Answer in concise, professional English with clear bullet points when helpful.' },
  { role: 'user', content: prompt }
]
      });
      const text = res.choices?.[0]?.message?.content ?? '';
      app.log.info({ text }, 'Groq analysis'); // ← временный лог
      return text;
    } catch (err) {
      app.log.warn({ err }, 'Groq failed');
    }
  }
  return '';
}

// предсказание + AI-разбор
app.post('/predict', async (req, reply) => {
  const { aId, bId } = req.body || {};
  const a = fighters.find(f => f.id === aId);
  const b = fighters.find(f => f.id === bId);
  if (!a || !b || aId === bId) return reply.code(400).send({ error: 'Bad fighters' });

  const fx = features(a, b);
  const topSignals = Object.entries(fx.parts)
    .sort(([,v1],[,v2]) => Math.abs(v2) - Math.abs(v1))
    .slice(0,3)
    .map(([k,v]) => ({ feature: k, impact: +v.toFixed(2) }));

const prompt = `Fight: ${a.name} vs ${b.name}
Features: ${JSON.stringify(fx.parts)}
Win probability for ${a.name}: ${(fx.pA*100).toFixed(1)}%.

Return a concise **Markdown** report with these exact sections and formatting:

### Key strengths
- 2–4 bullets per fighter

### Vulnerabilities
- 2–4 bullets per fighter

### Fight tilt
- 1–2 bullets explaining where the fight leans (striking/wrestling/grappling) and why

### Game plan
- RED corner: one compact bullet
- BLUE corner: one compact bullet

### Likely method of victory
- Pick a method (UD/TKO/SUB) and a 1-line rationale

Keep it punchy, no fluff. English only.`;
  const analysis = await getAnalysisWithFallback(prompt, app);

  return {
    fighters: { a: a.name, b: b.name },
    probability: {
      [a.name]: +(fx.pA*100).toFixed(1),
      [b.name]: +((1-fx.pA)*100).toFixed(1)
    },
    topSignals,
    analysis
  };
});

// Q&A about a matchup
app.post('/ask', async (req, reply) => {
  try {
    const { aId, bId, question } = req.body || {};
    if (!question || typeof question !== 'string') {
      return reply.code(400).send({ error: 'Provide question' });
    }

    let context = 'You are an MMA analyst. Answer in concise English.';
    let a = null, b = null, fx = null, topSignals = [];

    if (aId && bId && aId !== bId) {
      a = fighters.find(f => f.id === aId);
      b = fighters.find(f => f.id === bId);
      if (a && b) {
        fx = features(a, b);
        topSignals = Object.entries(fx.parts)
          .sort(([,v1],[,v2]) => Math.abs(v2) - Math.abs(v1))
          .slice(0,3)
          .map(([k,v]) => ({ feature: k, impact: +v.toFixed(2) }));
        context += `
Matchup: ${a.name} (RED) vs ${b.name} (BLUE)
Features: ${JSON.stringify(fx.parts)}
Top signals: ${JSON.stringify(topSignals)}
Win prob ${a.name}: ${(fx.pA*100).toFixed(1)}%, ${b.name}: ${((1-fx.pA)*100).toFixed(1)}%`;
      }
    }

    const res = await groq.chat.completions.create({
      model: 'llama-3.3-70b-versatile',
      temperature: 0.4,
      max_tokens: 480,
      messages: [
        { role: 'system', content: context },
        { role: 'user', content: question }
      ]
    });

    const answer = res.choices?.[0]?.message?.content ?? '';
    return { ok: true, answer };
  } catch (err) {
    req.log.error({ err }, 'ask failed');
    return reply.code(500).send({ ok: false, error: 'ASK_FAILED' });
  }
});
app.listen({ port: 5055, host: '0.0.0.0' });
