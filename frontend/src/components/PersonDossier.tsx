import { AtSign, CalendarClock, CarFront, FileText, Lock, MapPin, MessageSquare, Network, UserRound, Users, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '../api/client';
import type { Citation, PersonDossier as Dossier } from '../types';

function Cite({ citation, onSource }: { citation: Citation; onSource: (citation: Citation) => void }) {
  return <button className="citation" onClick={() => onSource(citation)}>
    <FileText size={12} /> {citation.fir_number} · Pg {citation.page_number}
  </button>;
}

export default function PersonDossier({ id, close, onSource, onCase, onAsk, onNetwork }: {
  id: string; close: () => void; onSource: (citation: Citation) => void;
  onCase: (caseNumber: string) => void; onAsk: (name: string) => void; onNetwork: (id: string) => void;
}) {
  const [data, setData] = useState<Dossier | null>(null);
  const [error, setError] = useState('');
  const closeRef = useRef(close);
  closeRef.current = close;
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;
    setData(null); setError('');
    api.dossier(id).then((dossier) => { if (active) setData(dossier); })
      .catch((failure) => { if (active) setError(errorMessage(failure)); });
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    const previous = document.activeElement;
    closeButton.current?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) closeRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    };
  }, []);

  const summary = data?.summary;
  return <aside className="dossier-drawer" role="dialog" aria-label="Person dossier">
    <header className="dossier-head">
      <div className="dossier-title"><span className="dossier-mark"><UserRound size={20} /></span>
        <div><small>Person dossier</small><h2>{data?.person.name ?? 'Loading…'}</h2></div></div>
      <button ref={closeButton} className="icon-button" aria-label="Close person dossier" onClick={close}><X size={17} /></button>
    </header>
    <div className="dossier-body">
      {error && <p className="error" role="alert">{error}</p>}
      {!data && !error && <p className="progress-text" role="status"><span className="spinner" /> Gathering every indexed record…</p>}
      {data && <>
        <div className="dossier-aliases">
          {data.person.aliases.length > 0 && <p><small>Also recorded as</small> {data.person.aliases.join(' · ')}</p>}
          {Object.entries(data.person.properties).filter(([key]) => !['aliases', 'role'].includes(key) && data.person.properties[key]).map(([key, value]) =>
            <p key={key}><small>{key.replaceAll('_', ' ')}</small> {Array.isArray(value) ? value.join(', ') : value}</p>)}
        </div>
        <div className="dossier-stats">
          {([['Cases', summary!.cases], ['Custody', summary!.custody_records], ['Accounts', summary!.accounts],
            ['Posts', summary!.posts], ['Vehicles', summary!.vehicles], ['Associates', summary!.associates],
            ['Locations', summary!.locations]] as [string, number][]).map(([label, value]) =>
            <div key={label}><strong>{value}</strong><small>{label}</small></div>)}
        </div>
        <div className="dossier-actions">
          <button className="button primary" onClick={() => onAsk(data.person.name)}>Ask about this person</button>
          <button className="button subtle" onClick={() => onNetwork(data.person.id)}><Network size={15} /> View network</button>
        </div>

        {data.cases.length > 0 && <section className="dossier-section">
          <h3><FileText size={16} /> Case records</h3>
          {data.cases.map((row) => <article key={row.id} className="dossier-row">
            <div><strong>{row.number}</strong><span>{row.role}{row.date_registered ? ' · ' + row.date_registered : ''}{row.police_station ? ' · ' + row.police_station : ''}</span></div>
            <div className="dossier-row-actions"><Cite citation={row.citation} onSource={onSource} />
              <button className="button subtle" onClick={() => onCase(row.number)}>Open case</button></div>
          </article>)}
        </section>}

        {data.custody.length > 0 && <section className="dossier-section">
          <h3><Lock size={16} /> Jail and custody</h3>
          {data.custody.map((row) => <article key={row.id} className="dossier-card">
            <div className="dossier-card-head"><strong>{row.prisoner_id || 'Custody record'}</strong><span>{row.status}</span></div>
            <p>{row.facility || 'Facility not recorded'}{row.block ? ' · Block ' + row.block : ''}{row.custody_type ? ' · ' + row.custody_type : ''}</p>
            <p><small>Admitted</small> {row.admission_date || 'not recorded'} <small>Released</small> {row.release_date || 'not recorded'}</p>
            {row.offences.length > 0 && <p><small>Offences</small> {row.offences.join(', ')}</p>}
            {row.cases.length > 0 && <p><small>Linked cases</small> {row.cases.join(', ')}</p>}
            {row.remarks && <p className="dossier-note">{row.remarks}</p>}
            <Cite citation={row.citation} onSource={onSource} />
          </article>)}
        </section>}

        {data.digital.accounts.length > 0 && <section className="dossier-section">
          <h3><AtSign size={16} /> Digital footprint</h3>
          {data.digital.accounts.map((account) => <article key={account.id} className="dossier-card">
            <div className="dossier-card-head"><strong>{account.platform} {account.handle}</strong><span>{account.post_count} posts</span></div>
            <p>{account.display_name}{account.email ? ' · ' + account.email : ''}{account.phone ? ' · ' + account.phone : ''}</p>
            <p><small>Created</small> {account.created_at || 'not recorded'}</p>
            <Cite citation={account.citation} onSource={onSource} />
            {account.posts.length > 0 && <div className="dossier-posts">
              {account.posts.map((post) => <article key={post.id} className="dossier-post">
                <div className="dossier-post-head"><strong>{post.posted_at || 'time unknown'}</strong>
                  {post.location_tag && <span><MapPin size={12} /> {post.location_tag}</span>}</div>
                <p>{post.text}</p>
                {post.references.length > 0 && <p className="dossier-refs"><small>References</small> {post.references.map((ref) => ref.name).join(' · ')}</p>}
                <Cite citation={post.citation} onSource={onSource} />
              </article>)}
            </div>}
          </article>)}
        </section>}

        {data.vehicles.length > 0 && <section className="dossier-section">
          <h3><CarFront size={16} /> Vehicles</h3>
          {data.vehicles.map((row) => <article key={row.id} className="dossier-row">
            <div><strong>{row.reg_no}</strong><span>{row.relationship}</span></div>
            <Cite citation={row.citation} onSource={onSource} />
          </article>)}
        </section>}

        {data.associates.length > 0 && <section className="dossier-section">
          <h3><Users size={16} /> Associates</h3>
          {data.associates.map((row) => <article key={row.id} className="dossier-row">
            <div><strong>{row.name}</strong><span>{row.relationship}{row.aliases.length ? ' · ' + row.aliases.join(', ') : ''}</span></div>
            <Cite citation={row.citation} onSource={onSource} />
          </article>)}
        </section>}

        {data.locations.length > 0 && <section className="dossier-section">
          <h3><MapPin size={16} /> Locations</h3>
          <div className="dossier-tags">{data.locations.map((row) => <span key={row.id}>{row.name}</span>)}</div>
        </section>}

        {data.timeline.length > 0 && <section className="dossier-section">
          <h3><CalendarClock size={16} /> Timeline</h3>
          <ol className="dossier-timeline">
            {data.timeline.map((row, index) => <li key={index} className={'timeline-' + row.kind}>
              <time>{row.date || 'date unknown'}</time>
              <div><strong>{row.title}</strong><span>{row.detail}</span></div>
              <Cite citation={row.citation} onSource={onSource} />
            </li>)}
          </ol>
        </section>}

        {data.gaps.length > 0 && <section className="dossier-section">
          <h3><MessageSquare size={16} /> Gaps in the record</h3>
          <ul className="dossier-gaps">{data.gaps.map((gap) => <li key={gap}>{gap}</li>)}</ul>
        </section>}
      </>}
    </div>
  </aside>;
}
