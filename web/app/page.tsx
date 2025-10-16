'use client';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

// Human-friendly labels and explanations for model features
const FEATURE_INFO: Record<string, { label: string; explain: string; unit?: string }> = {
  reach_diff:   { label: 'Reach difference', explain: 'Longer reach helps outside striking. Positive = RED has longer reach.', unit: 'in' },
  height_diff:  { label: 'Height difference', explain: 'Taller fighter controls distance and head height. Positive = RED is taller.', unit: 'cm' },
  strike_edge:  { label: 'Striking edge (SLpM–SApM)', explain: 'Net striking output minus damage taken. Positive = RED lands cleaner/more.' },
  acc_def:      { label: 'Accuracy + Defense', explain: 'Combined striking accuracy and defense. Positive = RED is more efficient.' },
  wrestle:      { label: 'Wrestling advantage', explain: 'Takedown volume & accuracy. Positive = RED has wrestling edge.' },
  tdd_edge:     { label: 'Takedown defense edge', explain: 'Ability to stuff takedowns. Positive = RED defends better.' },
  sub_edge:     { label: 'Submission threat', explain: 'Ground submission attempts/skill. Positive = RED is more dangerous on the mat.' },
  cardio:       { label: 'Cardio/decision win rate', explain: 'Likelihood to win longer fights. Positive = RED has better cardio.' },
  form:         { label: 'Recent form', explain: 'Recent win rate / momentum. Positive = RED is in better form.' },
  age_penalty:  { label: 'Age factor', explain: 'Penalty for being 35+. Positive = RED younger or ages better.' }
};

type Fighter = { id: string; name: string };

export default function Page() {
  const [aId, setAId] = useState('');
  const [bId, setBId] = useState('');
  const [question, setQuestion] = useState('');

  const fightersQ = useQuery({
    queryKey: ['fighters'],
    queryFn: async () => {
      const r = await fetch(process.env.NEXT_PUBLIC_API_URL + '/fighters');
      return r.json() as Promise<Fighter[]>;
    }
  });

  const predictM = useMutation({
    mutationFn: async (payload: { aId: string; bId: string }) => {
      const r = await fetch(process.env.NEXT_PUBLIC_API_URL + '/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return r.json();
    }
  });

  const askM = useMutation({
    mutationFn: async (payload: { aId?: string; bId?: string; question: string }) => {
      const r = await fetch(process.env.NEXT_PUBLIC_API_URL + '/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return r.json();
    }
  });

  const canPredict = aId && bId && aId !== bId;

  return (
    <main className="min-h-screen" style={{ padding: 24, maxWidth: 900, margin: '0 auto' }}>
      <h1 style={{ fontSize: 28, fontWeight: 700, marginBottom: 8 }}>UFC Fight Predictor</h1>
      <p style={{ color: '#aaa', marginBottom: 16 }}>Pick two fighters and get win probability & AI breakdown.</p>

      {/* Face-off */}
      <div className="grid grid-cols-[1fr_80px_1fr] items-center gap-3 my-5">
        <div className="bg-red-950/40 border border-red-900 rounded-xl p-3">
          <div className="text-red-300 text-xs">RED CORNER</div>
          <div className="text-lg font-semibold">
            {fightersQ.data?.find(f => f.id === aId)?.name || '—'}
          </div>
        </div>
        <div className="text-center text-2xl font-extrabold">VS</div>
        <div className="bg-blue-950/40 border border-blue-900 rounded-xl p-3">
          <div className="text-blue-300 text-xs">BLUE CORNER</div>
          <div className="text-lg font-semibold">
            {fightersQ.data?.find(f => f.id === bId)?.name || '—'}
          </div>
        </div>
      </div>

      {/* Fighter selectors */}
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: '1fr 1fr', marginBottom: 12 }}>
        <select value={aId} onChange={e => setAId(e.target.value)} style={{ padding: 12, background: '#111', color: '#fff', borderRadius: 12 }}>
          <option value="">— Fighter A —</option>
          {fightersQ.data?.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        <select value={bId} onChange={e => setBId(e.target.value)} style={{ padding: 12, background: '#111', color: '#fff', borderRadius: 12 }}>
          <option value="">— Fighter B —</option>
          {fightersQ.data?.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      </div>

      {/* Predict */}
      <button
        disabled={!canPredict || predictM.isPending}
        onClick={() => predictM.mutate({ aId, bId })}
        style={{ padding: '10px 16px', borderRadius: 12, background: canPredict ? '#dc2626' : '#333', color: '#fff' }}>
        {predictM.isPending ? 'Analyzing…' : 'Predict Fight'}
      </button>

      {/* Results */}
      {predictM.data && !predictM.data.error && (
        <div style={{ marginTop: 16, background: '#111', borderRadius: 16, padding: 16 }}>
          <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>Win Probability</h2>
          <div style={{ display: 'flex', gap: 16 }}>
            {Object.entries(predictM.data.probability).map(([name, p]: any) => {
              const isRed = predictM.data?.fighters?.a === name;
              const barColor = isRed ? '#dc2626' : '#2563eb';
              const nameColor = isRed ? '#fca5a5' : '#93c5fd';
              return (
                <div key={name} style={{ flex: 1 }}>
                  <div style={{ color: nameColor, fontSize: 12 }}>{name}</div>
                  <div style={{ fontSize: 24, fontWeight: 700 }}>{p}%</div>
                  <div style={{ height: 8, background: '#222', borderRadius: 8, marginTop: 8 }}>
                    <div style={{ height: 8, width: `${p}%`, background: barColor, borderRadius: 8 }} />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Top Signals */}
          <h3 style={{ marginTop: 16, marginBottom: 8, fontWeight: 600 }}>Top Factors (what they mean)</h3>
          <ul style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(3,1fr)' }}>
            {predictM.data.topSignals.map((s: any) => {
              const info = FEATURE_INFO[s.feature] || { label: s.feature, explain: 'Model feature', unit: undefined };
              const favoursRed = s.impact > 0; // positive = RED (fighter A), negative = BLUE (fighter B)
              const badgeBg = favoursRed ? '#7f1d1d' : '#1e3a8a';
              const badgeText = favoursRed ? 'favours RED' : 'favours BLUE';
              const value = s.impact > 0 ? `+${s.impact}` : `${s.impact}`;
              return (
                <li key={s.feature} style={{ background: '#1a1a1a', padding: 12, borderRadius: 12 }}>
                  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:6 }}>
                    <div style={{ fontWeight: 600 }}>{info.label}{info.unit ? ` (${info.unit})` : ''}</div>
                    <span style={{ fontSize: 11, padding: '2px 6px', borderRadius: 999, background: badgeBg }}>
                      {badgeText}
                    </span>
                  </div>
                  <div style={{ color:'#aaa', fontSize:12, marginBottom:8 }}>{info.explain}</div>
                  <div style={{ fontSize: 18, fontWeight: 700 }}>{value}</div>
                </li>
              );
            })}
          </ul>

       {/* AI Breakdown (Markdown) */}
{predictM.data.analysis && (
  <div style={{ marginTop: 16 }}>
    <h3 style={{ marginBottom: 8, fontWeight: 600 }}>AI Breakdown</h3>

    <article
      style={{
        background: '#0f0f0f',
        border: '1px solid #1f1f1f',
        borderRadius: 12,
        padding: 16,
        color: '#ddd',
        lineHeight: 1.5
      }}
      className="prose prose-invert"
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h3: ({node, ...props}) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 16, marginBottom: 8 }}>
    <span style={{
      background: 'linear-gradient(90deg, #2563eb33, #dc262633)',
      border: '1px solid #1f1f1f',
      color: '#fff',
      fontWeight: 800,
      fontSize: 12,
      padding: '6px 10px',
      borderRadius: 999
    }} {...props} />
  </div>
),
          ul: ({node, ...props}) => (
            <ul style={{ paddingLeft: 18, margin: '8px 0' }} {...props} />
          ),
          li: ({node, ...props}) => (
            <li
              style={{
                margin: '4px 0',
                listStyleType: 'disc'
              }}
              {...props}
            />
          ),
          strong: ({node, ...props}) => (
            <strong style={{ color: '#fff' }} {...props} />
          ),
          p: ({node, ...props}) => (
            <p style={{ margin: '6px 0' }} {...props} />
          )
        }}
      >
        {predictM.data.analysis}
      </ReactMarkdown>
    </article>
  </div>
)}

          {/* Q&A */}
          <div style={{ marginTop: 16, background: '#0f0f0f', borderRadius: 16, padding: 16 }}>
            <h3 style={{ marginBottom: 8, fontWeight: 600 }}>Ask AI about this fight</h3>
            <div style={{ display: 'grid', gap: 8, gridTemplateColumns: '1fr auto' }}>
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask (e.g. Who wins clinch control? High-risk fighter?)"
                style={{ padding: '10px 12px', borderRadius: 10, background: '#121212', color: '#fff', border: '1px solid #222' }}
              />
              <button
                onClick={() => askM.mutate({ aId, bId, question })}
                disabled={!question.trim() || askM.isPending}
                style={{ padding: '10px 16px', borderRadius: 10, background: '#2563eb', color: '#fff' }}>
                {askM.isPending ? 'Thinking…' : 'Ask'}
              </button>
            </div>

            {askM.data?.answer && (
              <div style={{ marginTop: 12, background: '#131313', border: '1px solid #1f1f1f', borderRadius: 12, padding: 12 }}>
                <pre style={{ whiteSpace: 'pre-wrap', color: '#ddd' }}>{askM.data.answer}</pre>
              </div>
            )}
          </div>
        </div>
      )}

      {predictM.data?.error && <p style={{ color: '#f87171', marginTop: 12 }}>{predictM.data.error}</p>}
    </main>
  );
}