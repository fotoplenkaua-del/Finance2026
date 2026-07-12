import React, { useState, useEffect } from 'react';

// 🔑 ВАШ КЛЮЧ FINNHUB
const API_KEY = 'd993gfhr01qssj1155r0d993gfhr01qssj1155rg';
const BASE = 'https://finnhub.io/api/v1';

async function getJSON(url) {
  try { const r = await fetch(url); return await r.json(); } catch { return null; }
}

// История в localStorage (сохраняется между запусками)
const loadHistory = () => {
  try { return JSON.parse(localStorage.getItem('ft_history') || '[]'); } catch { return []; }
};
const saveHistory = (h) => localStorage.setItem('ft_history', JSON.stringify(h));

// Загрузка исторических цен (Yahoo Finance через прокси allorigins)
async function getPriceHistory(ticker) {
  const t = ticker.toUpperCase();
  try {
    const yahoo = `https://query1.finance.yahoo.com/v8/finance/chart/${t}?range=6mo&interval=1d`;
    const url = `https://api.allorigins.win/raw?url=${encodeURIComponent(yahoo)}`;
    const res = await fetch(url);
    const json = await res.json();
    const result = json?.chart?.result?.[0];
    if (!result) return [];

    const timestamps = result.timestamp || [];
    const closes = result.indicators?.quote?.[0]?.close || [];

    const data = timestamps.map((ts, i) => ({
      date: new Date(ts * 1000).toISOString().slice(0, 10),
      close: closes[i],
    })).filter((d) => d.close != null && !isNaN(d.close));

    return data;
  } catch {
    return [];
  }
}

export default function FundamentalsTerminal() {
  const [ticker, setTicker] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [history, setHistory] = useState(loadHistory());
  const [prices, setPrices] = useState([]);
  const [news, setNews] = useState([]);

  const analyze = async (symbol) => {
    const t = (symbol || ticker).trim().toUpperCase();
    if (!t) return;
    setLoading(true); setError(''); setData(null); setPrices([]); setNews([]);

    const [quote, profile, metricsResp, recResp, targetResp] = await Promise.all([
      getJSON(`${BASE}/quote?symbol=${t}&token=${API_KEY}`),
      getJSON(`${BASE}/stock/profile2?symbol=${t}&token=${API_KEY}`),
      getJSON(`${BASE}/stock/metric?symbol=${t}&metric=all&token=${API_KEY}`),
      getJSON(`${BASE}/stock/recommendation?symbol=${t}&token=${API_KEY}`),
      getJSON(`${BASE}/stock/price-target?symbol=${t}&token=${API_KEY}`),
    ]);

    if (!quote || !quote.c || quote.c === 0) {
      setError('Тикер не найден или нет данных. Проверьте символ (например: AAPL, MSFT, PANW).');
      setLoading(false); return;
    }

    setData(buildResult(t, quote, profile || {}, metricsResp?.metric || {}, recResp || [], targetResp || {}));

    // История тикеров (с сохранением)
    const newHist = [t, ...history.filter((x) => x !== t)].slice(0, 12);
    setHistory(newHist); saveHistory(newHist);

    setLoading(false);

    // Параллельно догружаем график и новости (не блокируют основной результат)
    getPriceHistory(t).then(setPrices);
    const to = new Date().toISOString().slice(0, 10);
    const from = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    getJSON(`${BASE}/company-news?symbol=${t}&from=${from}&to=${to}&token=${API_KEY}`)
      .then((n) => setNews(Array.isArray(n) ? n.slice(0, 6) : []));
  };

  const clearHistory = () => { setHistory([]); saveHistory([]); };

  return (
    <div style={ST.page}>
      <div style={ST.head}>
        <div style={ST.logo}>FUNDAMENTALS TERMINAL</div>
        <div style={ST.sub}>фундаментал · аналитики · график · новости</div>
      </div>
      <div style={ST.hr} />
      <div style={ST.searchRow}>
        <div style={ST.prompt}>&gt;</div>
        <input style={ST.input} value={ticker}
          onChange={(e) => setTicker(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && analyze()}
          placeholder="ВВЕДИТЕ ТИКЕР" spellCheck={false} />
        <button style={ST.btn} onClick={() => analyze()} disabled={loading}>
          {loading ? '...' : 'АНАЛИЗИРОВАТЬ'}
        </button>
      </div>

      {history.length > 0 && (
        <div style={ST.histWrap}>
          <div style={ST.histRow}>
            {history.map((h) => (
              <span key={h} style={ST.histTag} onClick={() => { setTicker(h); analyze(h); }}>{h}</span>
            ))}
          </div>
          <span style={ST.histClear} onClick={clearHistory}>очистить историю ✕</span>
        </div>
      )}

      {error && <div style={ST.error}>{error}</div>}
      {data && <Report data={data} prices={prices} news={news} />}
      {!data && !error && <div style={ST.hint}>Введите тикер (AAPL, NVDA, PANW) и нажмите «АНАЛИЗИРОВАТЬ».</div>}
    </div>
  );
}

function Report({ data, prices, news }) {
  const recColors = { 'ПОКУПАТЬ': '#22c55e', 'ДЕРЖАТЬ': '#f5c518', 'ПРОДАВАТЬ': '#ef4444' };
  const rc = recColors[data.rec] || '#f5c518';
  return (
    <div style={ST.card}>
      <div style={ST.cardHead}>
        <div>
          <div style={ST.ticker}>{data.ticker}</div>
          <div style={ST.company}>{data.name}</div>
        </div>
        <div style={{ ...ST.stamp, color: rc, borderColor: rc }}>{data.rec}</div>
      </div>
      <div style={ST.summary} dangerouslySetInnerHTML={{ __html: data.summary }} />

      <div style={ST.metricsGrid}>
        {data.metrics.map((m, i) => (
          <div key={i} style={ST.metricCell}>
            <div style={ST.metricLabel}>{m.label}</div>
            <div style={{ ...ST.metricValue, color: m.color || '#e8e8e8' }}>{m.value}</div>
          </div>
        ))}
      </div>

      {/* ГРАФИК ЦЕНЫ */}
      <div style={ST.section}>
        <div style={ST.colTitle}>ГРАФИК ЦЕНЫ (~180 дней)</div>
        {prices.length > 1
          ? <PriceChart prices={prices} />
          : <div style={ST.loadingSm}>загрузка графика...</div>}
      </div>

      {/* Аналитики */}
      {data.analysts && (
        <div style={ST.section}>
          <div style={ST.colTitle}>КОНСЕНСУС АНАЛИТИКОВ</div>
          <div style={{ marginTop: 6 }}>
            <AnalystBar label="Strong Buy" value={data.analysts.strongBuy} color="#16a34a" max={data.analysts.max} />
            <AnalystBar label="Buy" value={data.analysts.buy} color="#22c55e" max={data.analysts.max} />
            <AnalystBar label="Hold" value={data.analysts.hold} color="#f5c518" max={data.analysts.max} />
            <AnalystBar label="Sell" value={data.analysts.sell} color="#f97316" max={data.analysts.max} />
            <AnalystBar label="Strong Sell" value={data.analysts.strongSell} color="#ef4444" max={data.analysts.max} />
          </div>
        </div>
      )}

      {/* Целевая цена */}
      {data.target && (
        <div style={ST.section}>
          <div style={ST.colTitle}>ЦЕЛЕВАЯ ЦЕНА (ТАРГЕТ)</div>
          <div style={ST.targetGrid}>
            <div style={ST.tCell}><div style={ST.metricLabel}>МИНИМУМ</div><div style={{...ST.metricValue,color:'#ef4444'}}>${data.target.low}</div></div>
            <div style={ST.tCell}><div style={ST.metricLabel}>СРЕДНЯЯ</div><div style={{...ST.metricValue,color:'#f5c518'}}>${data.target.median}</div></div>
            <div style={ST.tCell}><div style={ST.metricLabel}>МАКСИМУМ</div><div style={{...ST.metricValue,color:'#22c55e'}}>${data.target.high}</div></div>
            <div style={ST.tCell}><div style={ST.metricLabel}>ПОТЕНЦИАЛ</div><div style={{...ST.metricValue,color:data.target.upside>0?'#22c55e':'#ef4444'}}>{data.target.upside>0?'+':''}{data.target.upside}%</div></div>
          </div>
        </div>
      )}

      <div style={ST.twoCol}>
        <div style={ST.col}>
          <div style={ST.colTitle}>СИЛЬНЫЕ СТОРОНЫ</div>
          {data.strengths.map((s, i) => <div key={i} style={ST.bullet}>{s}</div>)}
        </div>
        <div style={ST.colDivider} />
        <div style={ST.col}>
          <div style={{ ...ST.colTitle, color: '#ef4444' }}>РИСКИ</div>
          {data.risks.map((r, i) => <div key={i} style={ST.bullet}>{r}</div>)}
        </div>
      </div>

      {/* НОВОСТИ */}
      {news.length > 0 && (
        <div style={ST.section}>
          <div style={ST.colTitle}>ПОСЛЕДНИЕ НОВОСТИ</div>
          {news.map((n, i) => (
            <a key={i} href={n.url} target="_blank" rel="noreferrer" style={ST.newsItem}>
              <span style={ST.newsDate}>{new Date(n.datetime * 1000).toLocaleDateString('ru-RU')}</span>
              <span style={ST.newsHead}>{n.headline}</span>
            </a>
          ))}
        </div>
      )}

      <div style={ST.consensus}>
        <span style={{ color: '#f5c518' }}>Итоговая оценка: </span>{data.consensus}
      </div>
    </div>
  );
}

// График SVG
function PriceChart({ prices }) {
  const w = 900, h = 260, pad = 40;
  const closes = prices.map((p) => p.close);
  const min = Math.min(...closes), max = Math.max(...closes);
  const range = max - min || 1;
  const x = (i) => pad + (i / (prices.length - 1)) * (w - pad * 2);
  const y = (v) => h - pad - ((v - min) / range) * (h - pad * 2);
  const path = prices.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(p.close).toFixed(1)}`).join(' ');
  const area = `${path} L ${x(prices.length-1)} ${h-pad} L ${x(0)} ${h-pad} Z`;
  const up = closes[closes.length-1] >= closes[0];
  const color = up ? '#22c55e' : '#ef4444';
  const first = prices[0].date, last = prices[prices.length-1].date;

  return (
    <svg width="100%" viewBox={`0 0 ${w} ${h}`} style={{ maxWidth: '100%', display: 'block' }}>
      <line x1={pad} y1={y(max)} x2={w-pad} y2={y(max)} stroke="#222" />
      <line x1={pad} y1={y(min)} x2={w-pad} y2={y(min)} stroke="#222" />
      <text x={pad} y={y(max)-4} fontSize="10" fill="#666">${max.toFixed(1)}</text>
      <text x={pad} y={y(min)+14} fontSize="10" fill="#666">${min.toFixed(1)}</text>
      <text x={pad} y={h-8} fontSize="10" fill="#666">{first}</text>
      <text x={w-pad} y={h-8} fontSize="10" fill="#666" textAnchor="end">{last}</text>
      <path d={area} fill={color} opacity="0.08" />
      <path d={path} fill="none" stroke={color} strokeWidth="2" />
    </svg>
  );
}

function AnalystBar({ label, value, color, max }) {
  const wd = max ? (value / max) * 100 : 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
      <span style={{ width: 90, fontSize: 11, color: '#999' }}>{label}</span>
      <div style={{ flex: 1, height: 16, background: '#1a1a1a', borderRadius: 3 }}>
        <div style={{ width: `${wd}%`, height: '100%', background: color, borderRadius: 3, transition: 'width .4s' }} />
      </div>
      <span style={{ width: 24, textAlign: 'right', fontSize: 12, color: '#ccc' }}>{value}</span>
    </div>
  );
}

function buildResult(ticker, q, p, m, recArr, tgt) {
  const price = q.c;
  const pe = m.peTTM ?? m.peBasicExclExtraTTM;
  const roe = m.roeTTM;
  const margin = m.netProfitMarginTTM;
  const de = m['totalDebt/totalEquityQuarterly'] ?? m['totalDebt/totalEquityAnnual'];
  const eps = m.epsTTM ?? m.epsBasicExclExtraItemsTTM;
  const revGrowth = m.revenueGrowthTTMYoy ?? m.revenueGrowthQuarterlyYoy;
  const divYield = m.currentDividendYieldTTM ?? m.dividendYieldIndicatedAnnual;
  const beta = m.beta;
  const week52high = m['52WeekHigh'];
  const week52low = m['52WeekLow'];

  const scores = [], strengths = [], risks = [];
  if (pe != null && pe > 0) {
    if (pe > 50) { scores.push(-1); risks.push(`Крайне высокая оценка: P/E ${fmt(pe)}x — мало запаса при замедлении роста`); }
    else if (pe < 15) { scores.push(1); strengths.push(`Умеренная оценка: P/E ${fmt(pe)}x выглядит привлекательно`); }
    else scores.push(0);
  }
  if (roe != null) {
    if (roe > 15) { scores.push(1); strengths.push(`Высокая рентабельность капитала (ROE ${fmt(roe)}%)`); }
    else if (roe < 5) { scores.push(-1); risks.push(`Низкая рентабельность капитала (ROE ${fmt(roe)}%)`); }
    else scores.push(0);
  }
  if (margin != null) {
    if (margin > 15) { scores.push(1); strengths.push(`Высокая чистая маржа (${fmt(margin)}%)`); }
    else if (margin < 5) { scores.push(-1); risks.push(`Низкая чистая маржа (${fmt(margin)}%)`); }
    else scores.push(0);
  }
  if (de != null) {
    if (de < 50) { scores.push(1); strengths.push(`Низкая долговая нагрузка (D/E ${fmt(de)})`); }
    else if (de > 200) { scores.push(-1); risks.push(`Высокая долговая нагрузка (D/E ${fmt(de)})`); }
    else scores.push(0);
  }
  if (revGrowth != null) {
    if (revGrowth > 15) { scores.push(1); strengths.push(`Уверенный рост выручки (~${fmt(revGrowth)}% г/г)`); }
    else if (revGrowth < 0) { scores.push(-1); risks.push(`Снижение выручки (${fmt(revGrowth)}% г/г)`); }
    else scores.push(0);
  }
  if (beta != null) {
    if (beta > 1.5) risks.push(`Высокая волатильность (бета ${fmt(beta)})`);
    else if (beta < 0.8) strengths.push(`Низкая волатильность (бета ${fmt(beta)})`);
  }

  let analysts = null, analystScore = 0;
  if (recArr && recArr.length > 0) {
    const r = recArr[0];
    const total = r.strongBuy + r.buy + r.hold + r.sell + r.strongSell;
    analysts = { strongBuy: r.strongBuy, buy: r.buy, hold: r.hold, sell: r.sell, strongSell: r.strongSell,
      max: Math.max(r.strongBuy, r.buy, r.hold, r.sell, r.strongSell, 1), total };
    if (total > 0) {
      const wv = (r.strongBuy*2 + r.buy - r.sell - r.strongSell*2) / total;
      if (wv > 0.5) analystScore = 2; else if (wv > 0.1) analystScore = 1;
      else if (wv < -0.5) analystScore = -2; else if (wv < -0.1) analystScore = -1;
      strengths.push(`Аналитики: ${r.strongBuy + r.buy} за покупку, ${r.hold} держать, ${r.sell + r.strongSell} за продажу`);
    }
  }

  let target = null;
  if (tgt && tgt.targetMedian) {
    const upside = ((tgt.targetMedian - price) / price) * 100;
    target = { low: fmt(tgt.targetLow), median: fmt(tgt.targetMedian), high: fmt(tgt.targetHigh), upside: fmt(upside) };
    if (upside > 15) { scores.push(1); strengths.push(`Потенциал роста к таргету +${fmt(upside)}%`); }
    else if (upside < -5) { scores.push(-1); risks.push(`Цена выше среднего таргета (потенциал ${fmt(upside)}%)`); }
  }

  const total = scores.reduce((a, b) => a + b, 0) + analystScore;
  let rec;
  if (total >= 3) rec = 'ПОКУПАТЬ'; else if (total <= -2) rec = 'ПРОДАВАТЬ'; else rec = 'ДЕРЖАТЬ';

  const summary =
    `<b style="color:#f5c518">${ticker}</b> — ${p.name || ticker}, сектор «${p.finnhubIndustry || 'Н/Д'}». ` +
    `Текущая цена $${fmt(price)}. ` +
    (pe != null && pe > 0 ? `P/E ${fmt(pe)}x. ` : '') +
    (revGrowth != null ? `Рост выручки ~${fmt(revGrowth)}% г/г. ` : '') +
    (roe != null && roe > 15 ? `Бизнес рентабелен (ROE ${fmt(roe)}%). ` : '') +
    (target ? `Средний таргет $${target.median} (потенциал ${target.upside}%). ` : '') +
    `Итоговый сигнал — «${rec}».`;

  const metrics = [
    { label: 'ЦЕНА', value: `$${fmt(price)}`, color: q.d > 0 ? '#22c55e' : '#ef4444' },
    { label: 'ИЗМ. ЗА ДЕНЬ', value: `${q.d > 0 ? '+' : ''}${fmt(q.dp)}%`, color: q.d > 0 ? '#22c55e' : '#ef4444' },
    { label: 'КАПИТАЛИЗАЦИЯ', value: p.marketCapitalization ? `$${(p.marketCapitalization / 1000).toFixed(1)} млрд` : '—' },
    { label: 'P/E', value: pe != null && pe > 0 ? `${fmt(pe)}x` : '—', color: pe > 50 ? '#ef4444' : (pe > 0 && pe < 15 ? '#22c55e' : undefined) },
    { label: 'ROE', value: roe != null ? `${fmt(roe)}%` : '—', color: roe > 15 ? '#22c55e' : undefined },
    { label: 'ЧИСТАЯ МАРЖА', value: margin != null ? `${fmt(margin)}%` : '—' },
    { label: 'ДОЛГ/КАПИТАЛ', value: de != null ? fmt(de) : '—', color: de < 50 ? '#22c55e' : (de > 200 ? '#ef4444' : undefined) },
    { label: 'РОСТ ВЫРУЧКИ', value: revGrowth != null ? `${fmt(revGrowth)}%` : '—', color: revGrowth > 10 ? '#22c55e' : undefined },
    { label: 'EPS (TTM)', value: eps != null ? `$${fmt(eps)}` : '—' },
    { label: 'БЕТА', value: beta != null ? fmt(beta) : '—', color: beta > 1.5 ? '#ef4444' : undefined },
    { label: 'ДИВ. ДОХОДНОСТЬ', value: divYield ? `${fmt(divYield)}%` : '0%' },
    { label: '52-НЕД ДИАПАЗОН', value: (week52low && week52high) ? `${fmt(week52low)}-${fmt(week52high)}` : '—' },
  ];

  return {
    ticker, name: p.name || ticker, rec, summary, metrics, analysts, target,
    strengths: strengths.length ? strengths : ['Данных для выделения сильных сторон недостаточно'],
    risks: risks.length ? risks : ['Явных рисков по доступным метрикам не выявлено'],
    consensus:
      `На основе ${scores.length} фундаментальных показателей` +
      (analysts ? ` и мнения ${analysts.total} аналитиков` : '') +
      ` — оценка «${rec}». Упрощённый автоанализ, НЕ является инвестиционной рекомендацией.`,
  };
}

function fmt(v) { if (v == null || isNaN(v)) return '—'; return (Math.round(v * 100) / 100).toString(); }

const mono = "'SF Mono','Consolas','Monaco',monospace";
const ST = {
  page: { minHeight: '100vh', background: '#0a0a0a', color: '#d8d8d8', fontFamily: mono, padding: 24, fontSize: 13 },
  head: { marginBottom: 4 },
  logo: { color: '#f5c518', fontSize: 22, fontWeight: 800, letterSpacing: 1 },
  sub: { color: '#666', fontSize: 12, marginTop: 4 },
  hr: { height: 1, background: '#2a2a2a', margin: '14px 0 20px' },
  searchRow: { display: 'flex', alignItems: 'center', gap: 12, border: '1px solid #2a2a2a', background: '#111', padding: '14px 16px', borderRadius: 4 },
  prompt: { color: '#f5c518', fontSize: 16, fontWeight: 700 },
  input: { flex: 1, background: 'transparent', border: 'none', outline: 'none', color: '#f5c518', fontFamily: mono, fontSize: 15, letterSpacing: 1, textTransform: 'uppercase' },
  btn: { background: '#f5c518', color: '#000', border: 'none', padding: '10px 20px', fontWeight: 700, fontSize: 12, letterSpacing: 1, cursor: 'pointer', borderRadius: 3, fontFamily: mono },
  histWrap: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, flexWrap: 'wrap', gap: 8 },
  histRow: { display: 'flex', gap: 8, flexWrap: 'wrap' },
  histTag: { border: '1px solid #2a2a2a', background: '#111', color: '#999', padding: '4px 10px', fontSize: 11, cursor: 'pointer', borderRadius: 3 },
  histClear: { color: '#555', fontSize: 11, cursor: 'pointer' },
  error: { marginTop: 16, border: '1px solid #7f1d1d', background: '#1a0a0a', color: '#ef4444', padding: 14, borderRadius: 4 },
  hint: { marginTop: 30, color: '#555', textAlign: 'center', padding: 40 },
  card: { marginTop: 16, border: '1px solid #2a2a2a', background: '#0d0d0d', borderRadius: 4, overflow: 'hidden' },
  cardHead: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', padding: '24px 24px 16px' },
  ticker: { color: '#fff', fontSize: 32, fontWeight: 800, letterSpacing: 1 },
  company: { color: '#777', fontSize: 13, marginTop: 4 },
  stamp: { border: '3px solid', padding: '8px 20px', fontSize: 22, fontWeight: 800, letterSpacing: 2, transform: 'rotate(-4deg)', borderRadius: 4 },
  summary: { padding: '0 24px 20px', lineHeight: 1.7, color: '#bbb', fontSize: 13, borderBottom: '1px solid #1f1f1f' },
  metricsGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(110px,1fr))', borderBottom: '1px solid #1f1f1f' },
  metricCell: { padding: '16px 14px', borderRight: '1px solid #1f1f1f' },
  metricLabel: { color: '#666', fontSize: 10, letterSpacing: 1, marginBottom: 8 },
  metricValue: { fontSize: 14, fontWeight: 600, lineHeight: 1.4 },
  section: { padding: 20, borderBottom: '1px solid #1f1f1f' },
  loadingSm: { color: '#555', fontSize: 12, padding: 20, textAlign: 'center' },
  targetGrid: { display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12, marginTop: 8 },
  tCell: { textAlign: 'center' },
  twoCol: { display: 'flex', borderBottom: '1px solid #1f1f1f' },
  col: { flex: 1, padding: 20 },
  colDivider: { width: 1, background: '#1f1f1f' },
  colTitle: { color: '#22c55e', fontSize: 11, letterSpacing: 1, marginBottom: 14, fontWeight: 700 },
  bullet: { color: '#aaa', fontSize: 12.5, lineHeight: 1.6, marginBottom: 12, paddingLeft: 14, borderLeft: '2px solid #2a2a2a' },
  newsItem: { display: 'flex', gap: 12, padding: '8px 0', borderBottom: '1px solid #161616', textDecoration: 'none', alignItems: 'baseline' },
  newsDate: { color: '#666', fontSize: 11, minWidth: 80 },
  newsHead: { color: '#bbb', fontSize: 12.5, lineHeight: 1.5 },
  consensus: { padding: 20, fontSize: 12.5, lineHeight: 1.6, color: '#999', background: '#0a0a0a' },
};
