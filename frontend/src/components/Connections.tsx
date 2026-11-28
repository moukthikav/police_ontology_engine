import { ArrowRight, Fingerprint, Link2, Search, UserRound, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { api, errorMessage } from '../api/client';
import type { Citation, Entity, Graph } from '../types';

function PersonPicker({ label, people, value, onChange }: {
  label: string; people: Entity[]; value: Entity | null; onChange: (person: Entity | null) => void;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const blurTimer = useRef<number | undefined>(undefined);
  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    return people.filter((person) => !term || person.name.toLowerCase().includes(term)).slice(0, 30);
  }, [people, query]);

  function choose(person: Entity) {
    onChange(person); setQuery(''); setOpen(false);
  }

  return <div className="connection-picker">
    <label>{label}</label>
    {value && <div className="connection-chosen"><UserRound size={15} /><strong>{value.name}</strong>
      <button className="icon-button" aria-label={'Clear ' + label} onClick={() => onChange(null)}><X size={14} /></button></div>}
    {!value && <>
      <div className="name-search"><Search size={15} />
        <input aria-label={label} value={query} placeholder="Type a name…" maxLength={80}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
          onFocus={() => { window.clearTimeout(blurTimer.current); setOpen(true); }}
          onBlur={() => { blurTimer.current = window.setTimeout(() => setOpen(false), 170); }} />
      </div>
      {open && <div className="name-results" role="listbox">
        {matches.length ? matches.map((person) => <button key={person.id} role="option" aria-selected={false}
          onMouseDown={(event) => event.preventDefault()} onClick={() => choose(person)}>
          <i style={{ background: '#8fbbe8' }} /><span><strong>{person.name}</strong><small>{person.type}</small></span>
        </button>) : <p>No person matches “{query}”.</p>}
      </div>}
    </>}
  </div>;
}

export default function Connections({ people, onSource, onPerson, onCase }: {
  people: Entity[]; onSource: (citation: Citation) => void; onPerson: (id: string) => void; onCase: (number: string) => void;
}) {
  const [first, setFirst] = useState<Entity | null>(null);
  const [second, setSecond] = useState<Entity | null>(null);
  const [path, setPath] = useState<Graph | null>(null);
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function find() {
    if (!first || !second || busy) return;
    setBusy(true); setError(''); setSearched(true); setPath(null);
    try {
      setPath(await api.path(first.id, second.id));
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }

  const relationLabel = (type: string) => type.replaceAll('_', ' ').toLowerCase();

  return <section className="panel connections-panel" aria-label="Person connections">
    <div className="panel-title"><Link2 size={18} /><h2>Person connections</h2>
      <p>Find a link between two people across every indexed record</p>
    </div>
    <div className="connections-body">
      <div className="connections-form">
        <PersonPicker label="Person X" people={people} value={first} onChange={(person) => { setFirst(person); setPath(null); setSearched(false); }} />
        <ArrowRight size={18} className="connections-arrow" />
        <PersonPicker label="Person Y" people={people} value={second} onChange={(person) => { setSecond(person); setPath(null); setSearched(false); }} />
        <button className="button primary" disabled={!first || !second || busy} onClick={() => void find()}>
          <Link2 size={16} /> {busy ? 'Tracing…' : 'Find connection'}
        </button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {searched && !busy && !path && !error && <div className="connection-empty">
        <Link2 size={24} />
        <h3>No recorded connection</h3>
        <p>No path up to six relationships was found between {first?.name} and {second?.name} in the indexed records.</p>
      </div>}
      {path && <div className="connection-result">
        <h3>Connection found · {path.edges.length} relationship{path.edges.length === 1 ? '' : 's'}</h3>
        <ol className="connection-chain">
          {path.nodes.map((node, index) => <li key={node.id}>
            <div className={'connection-node' + (node.type === 'Person' ? ' is-person' : '')}>
              <small>{node.type.replace(/([a-z])([A-Z])/g, '$1 $2')}</small>
              <strong>{node.name}</strong>
              {node.type === 'Person' && <button className="button subtle" onClick={() => onPerson(node.id)}>Dossier</button>}
              {node.type === 'Case' && <button className="button subtle" onClick={() => onCase(node.name)}>Open case</button>}
              {node.sources[0] && <button className="citation" onClick={() => onSource(node.sources[0])}><Fingerprint size={12} /> {node.sources[0].fir_number} · Pg {node.sources[0].page_number}</button>}
            </div>
            {index < path.edges.length && <div className="connection-edge"><ArrowRight size={14} /> {relationLabel(path.edges[index].type)}
              <button className="citation" onClick={() => onSource(path.edges[index].citation)}>source</button></div>}
          </li>)}
        </ol>
      </div>}
      <div className="connections-hint">
        <h3>What this checks</h3>
        <p>The search follows recorded relationships — shared cases, custody, social posts, mentions, vehicles and locations — even when the two people are not named in the same case. A missing path means the indexed records contain no link, not that no link exists.</p>
      </div>
    </div>
  </section>;
}
