import { CircleAlert, ClipboardList, Columns2, FileUp, Link2, MessagesSquare, Moon, Network, Sun } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from './api/client';
import Connections from './components/Connections';
import GraphExplorer from './components/GraphExplorer';
import HitlReviewPanel from './components/HitlReviewPanel';
import Navbar, { Brand, StorageStatus, type View } from './components/Navbar';
import PersonDossier from './components/PersonDossier';
import SearchChatPanel from './components/SearchChatPanel';
import SourceViewerDrawer from './components/SourceViewerDrawer';
import Uploads from './components/Uploads';
import type { ChatTurn, Citation, Graph, GraphView, GraphViewMode, Review, SearchResult, Status } from './types';

const navigation = [
  { id: 'workspace', label: 'Workspace', icon: Columns2 },
  { id: 'graph', label: 'Graph explorer', icon: Network },
  { id: 'connections', label: 'Connections', icon: Link2 },
  { id: 'chat', label: 'Chat', icon: MessagesSquare },
  { id: 'uploads', label: 'Uploads', icon: FileUp },
  { id: 'review', label: 'Review queue', icon: ClipboardList },
] as const;

const emptyView: GraphView = { mode: 'summary', nodes: [], edges: [], stats: {} };

export default function App() {
  const [dark, setDark] = useState(() => {
    try { return (localStorage.getItem('pole-theme') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark'; }
    catch { return false; }
  });
  const [view, setView] = useState<View>('workspace');
  const [status, setStatus] = useState<Status | null>(null);
  const [graph, setGraph] = useState<Graph>({ nodes: [], edges: [] });
  const [viewGraph, setViewGraph] = useState<GraphView>(emptyView);
  const [graphMode, setGraphMode] = useState<GraphViewMode>('summary');
  const [graphCase, setGraphCase] = useState<string | null>(null);
  const [graphPerson, setGraphPerson] = useState<string | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [source, setSource] = useState<Citation | null>(null);
  const [dossierId, setDossierId] = useState<string | null>(null);
  const [chatSeed, setChatSeed] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState('');
  const [queryError, setQueryError] = useState('');
  const [searching, setSearching] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const result: SearchResult | null = turns.at(-1)?.result ?? null;

  const refresh = useCallback(async () => {
    const [nextStatus, nextGraph, nextReviews] = await Promise.all([api.status(), api.graph(), api.reviews()]);
    setStatus(nextStatus); setGraph(nextGraph); setReviews(nextReviews); setConnectionError('');
  }, []);

  useEffect(() => {
    const update = () => void refresh().catch((error) => setConnectionError(errorMessage(error)));
    update();
    const timer = window.setInterval(update, 15000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    let active = true;
    if ((graphMode === 'case' && !graphCase) || (graphMode === 'person' && !graphPerson)) return;
    const params = graphMode === 'case' ? { case_number: graphCase! }
      : graphMode === 'person' ? { person_id: graphPerson!, depth: 2 } : {};
    api.graphView(graphMode, params).then((next) => { if (active) setViewGraph(next); })
      .catch((error) => { if (active) setConnectionError(errorMessage(error)); });
    return () => { active = false; };
  }, [graphMode, graphCase, graphPerson, status?.total_documents]);

  useEffect(() => {
    if (status?.total_documents === 0) {
      setTurns([]); setSource(null); setSelected(null); setQueryError('');
      setDossierId(null); setGraphMode('summary'); setGraphCase(null); setGraphPerson(null);
    }
  }, [status?.total_documents]);

  async function search(question: string, selectedId?: string) {
    setQueryError(''); setSearching(true); setSelected(null);
    try {
      const lastGrounded = [...turns].reverse().find(turn => turn.result.citations.length)?.result;
      const previousCases = [...new Set(lastGrounded?.citations.map(source => source.fir_number))].slice(0, 50);
      const reply = await api.query(question, turns.slice(-80).map(turn => turn.question),
        result?.pending_question, selectedId, result?.person_id, previousCases);
      setTurns(previous => [...previous, { question, result: reply }]);
    }
    catch (error) { setQueryError(errorMessage(error)); }
    finally { setSearching(false); }
  }

  function changeGraphMode(mode: GraphViewMode, value?: string) {
    setSelected(null);
    setGraphMode(mode);
    if (mode === 'case') { setGraphCase(value ?? null); setGraphPerson(null); }
    else if (mode === 'person') { setGraphPerson(value ?? graphPerson); setGraphCase(null); }
    else { setGraphCase(null); setGraphPerson(null); }
  }

  function openCase(caseNumber: string) {
    setDossierId(null);
    changeGraphMode('case', caseNumber);
    setView('graph');
  }

  function openPerson(id: string) {
    setDossierId(id);
  }

  function viewNetwork(id: string) {
    setDossierId(null);
    changeGraphMode('person', id);
    setView('graph');
  }

  function askAbout(name: string) {
    setDossierId(null);
    setChatSeed(`Tell me everything about ${name}`);
    setView('chat');
  }

  const showGraph = view === 'graph' || view === 'workspace';
  const showSearch = view === 'chat';
  return <div className="app-shell" data-theme={dark ? "dark" : "light"}>
    <aside className="sidebar"><Brand />
    <nav className="navigation" aria-label="Workspace views">
      {navigation.map(({ id, label, icon: Icon }) => <button key={id} aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}>
        <Icon size={16} /> {label}
        {id === 'review' && status && status.pending_reviews > 0 && <span className="count">{status.pending_reviews}</span>}
      </button>)}

    </nav>
    <button className="theme-switch" onClick={() => {
      setDark(!dark); try { localStorage.setItem('pole-theme', dark ? 'light' : 'dark'); } catch {}
    }}>{dark ? <Sun size={16} /> : <Moon size={16} />}{dark ? 'Light appearance' : 'Dark appearance'}</button>
    <StorageStatus status={status} /></aside>
    <div className="work-area">
    <Navbar title={view === 'workspace' ? 'Investigation workspace' : navigation.find(item => item.id === view)!.label} onUpload={() => setView('uploads')} />
    {view === 'workspace' && <dl className="workspace-summary">{[ 
      ['Indexed records', status?.total_documents], ['Entities', status?.total_nodes],
      ['Relationships', status ? graph.edges.length : undefined], ['Cross-case links', status?.cross_case_links],
    ].map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value ?? '–'}</dd></div>)}</dl>}
    {connectionError && <div className="connection-error" role="alert"><CircleAlert size={16} />{connectionError}<button className="button subtle" onClick={() => void refresh().catch((error) => setConnectionError(errorMessage(error)))}>Retry</button></div>}
    <main className={'workspace view-' + view + (source ? ' with-source' : '') + (dossierId ? ' with-dossier' : '')}>
      {showSearch && <SearchChatPanel search={(question, id) => void search(question, id)} turns={turns} reset={() => {
        setTurns([]); setQueryError(''); setSelected(null);
      }} busy={searching} error={queryError} onSource={setSource} fullPage={view === 'chat'}
        onPerson={openPerson} onCase={openCase} seed={chatSeed} onSeedUsed={() => setChatSeed(null)} />}
      {showGraph && <GraphExplorer view={viewGraph} cases={graph.nodes.filter(node => node.type === 'Case')}
        mode={graphMode} caseNumber={graphCase} personId={graphPerson} selected={selected} setSelected={setSelected}
        matches={result?.matched_subgraph ?? null} onMode={changeGraphMode} onPerson={openPerson} onCase={openCase} onSource={setSource} />}
      {view === 'connections' && <Connections people={graph.nodes.filter(node => node.type === 'Person')}
        onSource={setSource} onPerson={openPerson} onCase={openCase} />}
      {view === 'uploads' && <Uploads complete={refresh} focus={() => { setView('graph'); changeGraphMode('summary'); }} />}
      {view === 'review' && <HitlReviewPanel reviews={reviews} refresh={refresh} onSource={setSource} />}
      {source && <SourceViewerDrawer citation={source} close={() => setSource(null)} />}
      {dossierId && <PersonDossier id={dossierId} close={() => setDossierId(null)} onSource={setSource}
        onCase={openCase} onAsk={askAbout} onNetwork={viewNetwork} />}
    </main></div>
  </div>;
}
