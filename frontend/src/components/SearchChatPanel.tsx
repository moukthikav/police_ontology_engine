import { ArrowUp, ArrowUpRight, ChevronDown, FileText, MessagesSquare, Search, UserRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ChatTurn, Citation } from '../types';

const examples = [
  'Which cases involve AP02AB1234?',
  'How are FIR-104/2025 and FIR-042/2026 connected?',
  'Tell me everything about Suresh @ Suri',
];

export default function SearchChatPanel({ search, turns, reset, busy, error, onSource, fullPage = false, onPerson, onCase, seed, onSeedUsed }: {
  search: (question: string, id?: string) => void; turns: ChatTurn[]; reset: () => void; busy: boolean;
  error: string; onSource: (citation: Citation) => void; fullPage?: boolean;
  onPerson?: (id: string) => void; onCase?: (caseNumber: string) => void;
  seed?: string | null; onSeedUsed?: () => void;
}) {
  const [input, setInput] = useState('');
  const result = turns.at(-1)?.result;
  const bottom = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (turns.length) bottom.current?.scrollIntoView({ block: 'nearest' }); }, [turns]);
  useEffect(() => {
    if (!seed) return;
    setInput(seed);
    field.current?.focus();
  }, [seed]);
  function submit(question: string) {
    if (question.trim().length >= 1 && !busy) {
      setInput('');
      onSeedUsed?.();
      search(question.trim());
    }
  }
  return <section className={'panel search-panel' + (fullPage ? ' full-page' : '')} aria-label="GraphRAG search">
    <div className="panel-title"><MessagesSquare size={18} /><h2>Case assistant</h2>
      {!!turns.length && <button className="button subtle fit" disabled={busy} onClick={() => {reset(); setInput('');}}>New chat</button>}</div>
    <div className="search-body">
      {!result && !busy && <div className="search-empty">
        <Search size={26} strokeWidth={1.5} className="search-mark" />
        <h3>Ask the records</h3>
        <p>Find a person, trace a vehicle, or follow a connection back to its source. Ask “tell me everything about …” to open a full dossier.</p>
      </div>}
      {busy && <p className="progress-text" role="status"><span className="spinner" /> Searching records and relationships…</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {turns.map(({ question, result }, turnIndex) => <div key={turnIndex} className="answer chat-turn">
        <p className="chat-question">{question}</p>
        {result.answer.split(/\n{2,}/).map((line, index) => <p key={index}>
          {line.split(/(\[\d+\])/).map((part, i) => {
            const reference = /^\[(\d+)\]$/.exec(part);
            const source = reference ? result.citations[Number(reference[1]) - 1] : undefined;
            return source ? <button key={i} className="citation" onClick={() => onSource(source)}>
              <FileText size={12} /> {source.fir_number} · Pg {source.page_number}
            </button> : part;
          })}
        </p>)}
        {result.resolution === 'dossier' && result.dossier && <div className="dossier-inline">
          <div className="dossier-inline-stats">
            {([['Cases', result.dossier.summary.cases], ['Custody', result.dossier.summary.custody_records],
              ['Accounts', result.dossier.summary.accounts], ['Posts', result.dossier.summary.posts],
              ['Vehicles', result.dossier.summary.vehicles], ['Associates', result.dossier.summary.associates]] as [string, number][]).map(([label, value]) =>
              <span key={label}><strong>{value}</strong>{label}</span>)}
          </div>
          {result.dossier.cases.length > 0 && <div className="dossier-inline-cases">
            {result.dossier.cases.map((row) => <button key={row.id} className="button subtle" onClick={() => onCase?.(row.number)}>
              {row.number} · {row.role}
            </button>)}
          </div>}
          <button className="button primary" onClick={() => result.person_id && onPerson?.(result.person_id)}>
            <UserRound size={15} /> Open full dossier
          </button>
        </div>}
        {result.resolution !== 'dossier' && result.person_id && <button className="button subtle dossier-open" onClick={() => onPerson?.(result.person_id!)}>
          <UserRound size={15} /> Open full dossier
        </button>}
        {result.candidates?.map(candidate => <button key={candidate.id} className="person-candidate"
          disabled={busy || turnIndex !== turns.length - 1}
          onClick={() => search('Confirm ' + candidate.name, candidate.id)}>
          <strong>{candidate.name}</strong><small>{candidate.score}/100 similarity</small>
          <span>{[...candidate.stations, ...candidate.cases].join(' · ')}</span>
          {!!candidate.reasons.length && <span>Matched {candidate.reasons.join(', ')}</span>}
        </button>)}
        {!result.pending_question && <details className="telemetry">
          <summary>Retrieval details <ChevronDown size={15} /></summary>
          <h4>Graph traversal</h4>
          <pre>{result.cypher_executed ?? 'In-memory traversal · ' + result.matched_subgraph.edges.length + ' relationships'}</pre>
          <h4>Hybrid passage matches</h4>
          {result.top_k_chunks.map((chunk) => <button className="chunk" key={chunk.chunk_id} onClick={() => onSource(chunk)}>
            <strong>{chunk.fir_number} · Pg {chunk.page_number}</strong><span>{chunk.cosine != null ? "Cosine " + chunk.cosine.toFixed(2) : "Lexical"}</span><small>{chunk.text}</small>
          </button>)}
          {!result.top_k_chunks.length && <p>No vector matches.</p>}
        </details>}
      </div>)}
      <div ref={bottom} />
      {!result && <div className="examples"><span>Suggested questions</span>
        {examples.map((example) => <button key={example} disabled={busy} onClick={() => submit(example)}>{example}<ArrowUpRight size={14} /></button>)}
      </div>}
    </div>
    <form className="search-form" onSubmit={(event) => { event.preventDefault(); submit(input); }}>
      <label className="sr-only" htmlFor="question">Search case records</label>
      <textarea id="question" ref={field} value={input} rows={2} maxLength={1000} placeholder="Ask about the case records…" onChange={(event) => setInput(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); submit(input); } }} />
      <button className="button primary icon-button" type="submit" aria-label="Search" disabled={busy || !input.trim()}><ArrowUp size={18} /></button>
    </form>
  </section>;
}
