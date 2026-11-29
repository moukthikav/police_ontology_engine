import { Check, FileUp, FolderOpen, UploadCloud, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { api, errorMessage } from '../api/client';
import type { UploadResult } from '../types';

const stages = [
  ['parse', 'Read document'], ['normalize', 'Normalize identifiers'], ['embed', 'Generate embeddings'],
  ['extract', 'Extract ontology'], ['resolve', 'Resolve entities'], ['save', 'Save to graph'],
];

export default function Uploads({ complete, focus }: { complete: () => Promise<void>; focus: (id: string) => void }) {
  const filePicker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [type, setType] = useState('FIR');
  const [station, setStation] = useState('');
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(-1);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [error, setError] = useState('');

  function select(next?: File) {
    if (!next) return;
    setError(''); setResult(null); setStep(-1);
    if (!/\.(pdf|txt|json)$/i.test(next.name)) { setError('Choose a PDF, TXT or JSON file.'); setFile(null); return; }
    setFile(next);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true); setError(''); setStep(0);
    try {
      const id = await api.upload(file, type, station);
      for (;;) {
        const job = await api.job(id);
        setStep(stages.findIndex(([key]) => key === job.stage));
        if (job.status === 'failed') throw new Error(job.error || 'Upload failed.');
        if (job.status === 'complete' && job.result) {
          setResult(job.result); setStep(stages.length); await complete(); return;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 350));
      }
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }

  function reset() {
    setFile(null); setResult(null); setStep(-1); setError(''); setStation('');
  }

  return <section className="panel uploads-panel" aria-label="Upload records">
    <div className="panel-title"><FileUp size={18} /><h2>Upload records</h2>
      <p>PDF, UTF-8 text, or structured JSON</p>
      {result && <button className="button subtle fit" disabled={busy} onClick={reset}>Upload another</button>}
    </div>
    <div className="uploads-body">
      <div className="uploads-layout">
        <form className="uploads-form" onSubmit={(event) => void submit(event)}>
          <button type="button" className={'dropzone' + (drag ? ' dragging' : '')} disabled={busy} onClick={() => filePicker.current?.click()}
            onDragOver={(event) => { event.preventDefault(); if (!busy) setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(event) => { event.preventDefault(); setDrag(false); if (!busy) select(event.dataTransfer.files[0]); }}>
            <UploadCloud size={32} />
            <strong>{file?.name ?? 'Drop a file or browse'}</strong>
            <span>{file ? Math.ceil(file.size / 1024) + ' KB' : 'PDF, TXT or JSON · labelled jail/social exports become citable pages'}</span>
          </button>
          <input ref={filePicker} type="file" accept=".pdf,.txt,.json" hidden onChange={(event) => { select(event.target.files?.[0]); event.target.value = ''; }} />
          <div className="upload-fields">
            <label>Document type<select value={type} disabled={busy} onChange={(event) => setType(event.target.value)}>
              <option>FIR</option><option>Case Diary</option><option>Chargesheet</option>
              <option>Jail Record</option><option>Social Media</option><option>Other</option>
            </select></label>
            <label>Police station<input value={station} disabled={busy} maxLength={160} onChange={(event) => setStation(event.target.value)} placeholder="Optional" /></label>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="review-actions">
            <button type="submit" className="button primary" disabled={!file || busy}>
              <FileUp size={16} /> {busy ? 'Processing…' : 'Upload & index'}
            </button>
            {file && !busy && <button type="button" className="button subtle" onClick={reset}><X size={15} /> Clear</button>}
          </div>
        </form>

        <aside className="uploads-guide">
          <h3><FolderOpen size={16} /> Sample records</h3>
          <p>The <code>dataset</code> folder contains fictional FIRs, jail records and social profiles you can use to try the engine.</p>
          <ul>
            <li><strong>FIRs</strong> — 12-page case records, PDF and TXT.</li>
            <li><strong>Jail records</strong> — PDF/TXT custody registers or JSON with custody dates and linked FIRs.</li>
            <li><strong>Social profiles</strong> — PDF/TXT platform exports or JSON with posts, mentions and vehicles.</li>
          </ul>
          <p>All sample data is invented. Structured JSON and labelled PDF/TXT exports keep their page numbers and verbatim quotes so every extracted fact remains citable.</p>
        </aside>
      </div>

      {step >= 0 && <ol className="upload-progress" aria-label="Ingestion progress">{stages.map(([key, label], index) => <li key={key} className={index <= step ? 'stage-active' : ''}>
        {index < step ? <Check size={14} /> : index === step && busy ? <span className="spinner" /> : <i />}{label}
      </li>)}</ol>}
      {result && <div className="upload-result"><h3>{result.fir_number} {result.duplicate ? 'already indexed' : 'indexed'}</h3>
        <div><span><strong>{result.nodes_extracted}</strong> Entities</span><span><strong>{result.edges_extracted}</strong> Relationships</span>
          <span><strong>{result.cross_case_links_found}</strong> Cross-case links</span><span><strong>{result.hitl_flagged}</strong> Reviews flagged</span></div>
        {result.case_id && <button className="button primary" onClick={() => focus(result.case_id!)}>Focus case on graph</button>}
      </div>}
    </div>
  </section>;
}
