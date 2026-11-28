import { Background, BackgroundVariant, Controls, Handle, MarkerType, Position, ReactFlow, useReactFlow, type Node, type NodeProps } from '@xyflow/react';
import { AtSign, Building2, CarFront, Clock3, Fingerprint, FolderOpen, GitBranch, Landmark, LocateFixed, Lock, MapPin, MessageSquare, Network, Scale, ScanLine, Search, SlidersHorizontal, UserRound, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, errorMessage } from '../api/client';
import { entityTypes, type Citation, type Entity, type EntityType, type Graph, type GraphView, type GraphViewMode } from '../types';

const colors: Record<EntityType, string> = {
  Person: '#eaa5b3', Case: '#e7c27e', Crime: '#c8aeef', Location: '#92c7b0',
  Vehicle: '#f6b75d', Organisation: '#ed8fc3', Evidence: '#6dd9e5',
  PoliceStation: '#8eabce', OffenceSection: '#c9a985', TimeWindow: '#a3b7bd',
  JailRecord: '#d7a6e8', SocialAccount: '#7fc8e8', SocialPost: '#9ed7b6',
};
const columns: EntityType[][] = [
  ['PoliceStation', 'OffenceSection'], ['Case'], ['Person', 'Evidence'],
  ['Vehicle', 'Crime', 'Organisation'], ['Location', 'TimeWindow', 'JailRecord', 'SocialAccount', 'SocialPost'],
];

const glyphs = { Case: FolderOpen, Person: UserRound, Crime: ScanLine, Location: MapPin,
  Vehicle: CarFront, Organisation: Building2, Evidence: Fingerprint, PoliceStation: Landmark,
  OffenceSection: Scale, TimeWindow: Clock3, JailRecord: Lock, SocialAccount: AtSign, SocialPost: MessageSquare };
type DiagramNode = Node<{ entity: Entity; faded: boolean; focused: boolean; anchor: boolean }, 'entity'>;

function EntityNode({ data }: NodeProps<DiagramNode>) {
  const { entity, focused, faded } = data;
  const Glyph = glyphs[entity.type];
  return <div className={'entity-node ' + (focused ? 'entity-focused ' : '') + (faded ? 'entity-faded ' : '') + (data.anchor ? 'entity-anchor' : '')} style={{ '--entity-color': colors[entity.type] } as React.CSSProperties}>
    <Handle type="target" position={Position.Left} />
    <span className="node-glyph"><Glyph size={23} strokeWidth={1.6} /></span>
    <small>{entity.type.replace(/([a-z])([A-Z])/g, '$1 $2')}</small>
    <strong title={entity.name}>{entity.name}</strong>
    <Handle type="source" position={Position.Right} />
  </div>;
}
const nodeTypes = { entity: EntityNode };

function Recenter({ revision }: { revision: string }) {
  const { fitView } = useReactFlow();
  useEffect(() => {
    const timer = window.setTimeout(() => { void fitView({ padding: 0.12, duration: 260, maxZoom: 1 }); }, 90);
    return () => window.clearTimeout(timer);
  }, [revision, fitView]);
  return null;
}

export default function GraphExplorer({ view, cases, mode, caseNumber, personId, selected, setSelected, matches, onMode, onPerson, onCase, onSource }: {
  view: GraphView; cases: Entity[]; mode: GraphViewMode; caseNumber: string | null; personId: string | null;
  selected: string | null; setSelected: (id: string | null) => void; matches: Graph | null;
  onMode: (mode: GraphViewMode, value?: string) => void; onPerson: (id: string) => void;
  onCase: (caseNumber: string) => void; onSource: (source: Citation) => void;
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setCompact(entry.contentRect.width < 500));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const [pathOpen, setPathOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<EntityType[]>([]);
  const [nameQuery, setNameQuery] = useState('');
  const [nameFocus, setNameFocus] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [path, setPath] = useState<Graph | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  const entity = view.nodes.find((node) => node.id === selected);
  const activePath = path && path.nodes.every((node) => view.nodes.some((current) => current.id === node.id)) ? path : null;
  const available = entityTypes.filter((type) => view.nodes.some((node) => node.type === type));
  const nameMatches = nameQuery.trim().length < 1 ? [] : view.nodes
    .filter((node) => node.name.toLowerCase().includes(nameQuery.trim().toLowerCase()))
    .sort((a, b) => a.name.toLowerCase().indexOf(nameQuery.trim().toLowerCase()) - b.name.toLowerCase().indexOf(nameQuery.trim().toLowerCase()) || a.name.localeCompare(b.name))
    .slice(0, 20);

  const diagram = useMemo(() => {
    const present = new Set(view.nodes.map((node) => node.id));
    const source = activePath ?? matches;
    const focused = new Set((source?.nodes ?? []).map((node) => node.id).filter((id) => present.has(id)));
    const focusEdges = new Set((source?.edges ?? []).map((edge) => edge.id));
    if (selected && !activePath) {
      focused.clear();
      focusEdges.clear();
      focused.add(selected);
      view.edges.forEach((edge) => {
        if ([edge.source, edge.target].includes(selected)) {
          focused.add(edge.source); focused.add(edge.target); focusEdges.add(edge.id);
        }
      });
    }
    const show = view.nodes.filter(node => !filters.length || filters.includes(node.type));
    const anchor = mode === 'case'
      ? show.find(node => node.type === 'Case' && node.name === caseNumber)
      : mode === 'person' ? show.find(node => node.id === personId) : undefined;
    const orbit = show.filter(node => node.id !== anchor?.id);
    const nodes: DiagramNode[] = show.map(node => {
      let position;
      if (anchor) {
        const angle = (orbit.indexOf(node) / Math.max(1, orbit.length)) * Math.PI * 2 - Math.PI / 2;
        const factor = Math.max(1, orbit.length / 9);
        position = node.id === anchor.id ? { x: 0, y: 0 } :
          { x: Math.cos(angle) * (compact ? 139 : 255) * factor, y: Math.sin(angle) * (compact ? 212 : 177) * factor };
      } else {
        const column = Math.max(0, columns.findIndex(types => types.includes(node.type)));
        const group = show.filter(n => columns[column].includes(n.type));
        position = { x: column * 200, y: (group.indexOf(node) - (group.length - 1) / 2) * 110 };
      }
      return { id: node.id, type: 'entity', position,
        data: { entity: node, anchor: node.id === anchor?.id, focused: focused.has(node.id),
          faded: focused.size > 0 && !focused.has(node.id) } };
    });
    const visible = new Set(nodes.map((node) => node.id));
    const edges = view.edges.filter((edge) => visible.has(edge.source) && visible.has(edge.target)).map((edge) => {
      const active = focusEdges.has(edge.id);
      const color = active ? '#8fc4f0' : '#6a849c';
      return {
        id: edge.id, source: edge.source, target: edge.target, type: anchor ? 'straight' : 'default',
        markerEnd: { type: MarkerType.ArrowClosed, color, width: 14, height: 14 },
        style: { stroke: color, strokeWidth: active ? 2.2 : 1.65, opacity: focusEdges.size && !active ? 0.17 : 0.77 },
        label: active ? edge.type.replaceAll('_', ' ').toLowerCase() : undefined,
        labelStyle: { fill: '#d6e9fa', fontSize: 10 },
        labelBgStyle: { fill: '#14202e' },
      };
    });
    return { nodes, edges };
  }, [view, filters, selected, activePath, matches, mode, caseNumber, personId, compact]);

  async function findPath() {
    setError(''); setPath(null); setLoading(true);
    try {
      setPath(await api.path(from, to));
      setSelected(null); setFilters([]); setRevision((value) => value + 1);
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setLoading(false); }
  }

  const scopeValue = mode === 'case' ? caseNumber ?? '' : mode === 'summary' ? 'summary' : mode === 'person' ? 'person' : 'all';
  const caption = mode === 'case' ? caseNumber ?? 'Case'
    : mode === 'person' ? 'Person network · ' + String(view.stats.person ?? '')
    : mode === 'summary' ? 'Case index · ' + String(view.stats.cases ?? cases.length) + ' cases' : 'All records';

  return <section className="panel graph-panel" aria-label="Ontology graph">
    <div className="panel-title graph-heading"><Network size={18} /><h2>Relationship graph</h2>
      <button className="icon-button fit" title="Fit graph to view" aria-label="Fit graph to view" onClick={() => setRevision(value => value + 1)}><LocateFixed size={17} /></button>
    </div>
    <div className="graph-toolbar"><label className="case-select"><FolderOpen size={15} />
      <select aria-label="Graph scope" value={scopeValue} onChange={event => {
        const value = event.target.value;
        setPath(null); setSelected(null); setFilters([]);
        if (value === 'summary') onMode('summary');
        else if (value === 'all') onMode('all');
        else if (value !== 'person') onMode('case', value);
      }}>
        <option value="summary">Case index</option>
        <option value="all">All records</option>
        {mode === 'person' && <option value="person">{String(view.stats.person ?? 'Person network')}</option>}
        {cases.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
      </select></label>
      <button className="tool-toggle" aria-expanded={filterOpen} onClick={() => setFilterOpen(!filterOpen)}><SlidersHorizontal size={15} /> Filters{filters.length ? ' (' + filters.length + ')' : ''}</button>
      <button className="tool-toggle" aria-expanded={pathOpen} onClick={() => setPathOpen(!pathOpen)}><GitBranch size={15} /> Find path</button>
    </div>
    {pathOpen && <div className="pathbar">
      <GitBranch size={16} />
      <select aria-label="Entity A" value={from} onChange={(event) => setFrom(event.target.value)}><option value="">Entity A</option>{view.nodes.map((node) => <option key={node.id} value={node.id}>{node.name}</option>)}</select>
      <span>→</span>
      <select aria-label="Entity B" value={to} onChange={(event) => setTo(event.target.value)}><option value="">Entity B</option>{view.nodes.map((node) => <option key={node.id} value={node.id}>{node.name}</option>)}</select>
      <button className="button subtle" disabled={!from || !to || loading} onClick={() => void findPath()}>{loading ? 'Finding…' : 'Find path'}</button>
      {activePath && <button className="icon-button" aria-label="Clear path" onClick={() => setPath(null)}><X size={16} /></button>}
    </div>}
    {error && <p className="path-message error" role="alert">{error}</p>}
    {activePath && <p className="path-message">{activePath.nodes.map((node) => node.name).join(' → ')}</p>}
    <div ref={canvas} className={compact ? "graph-canvas compact" : "graph-canvas"}>
      <ReactFlow nodes={diagram.nodes} edges={diagram.edges} nodeTypes={nodeTypes} nodesDraggable={false} nodesConnectable={false}
        minZoom={0.18} maxZoom={2.4} fitView
        onPaneClick={() => setSelected(null)}
        onNodeClick={(_, node) => {
          setPath(null);
          const target = node.data.entity;
          if (target.type === 'Person') { setSelected(target.id); onPerson(target.id); return; }
          if (target.type === 'Case' && mode === 'summary') { onCase(target.name); return; }
          setSelected(target.id);
          if (target.sources[0]) onSource(target.sources[0]);
        }}
        onEdgeClick={(_, edge) => {
          const relation = view.edges.find((item) => item.id === edge.id);
          if (relation) onSource(relation.citation);
        }}>
        <Background variant={BackgroundVariant.Dots} color="#2a4057" gap={19} size={0.9} />
        <Controls position="bottom-left" showInteractive={false} />
        <Recenter revision={revision + ':' + compact + ':' + diagram.nodes.map((node) => node.id).join(',')} />
      </ReactFlow>
      {!diagram.nodes.length && <div className="canvas-empty">{view.nodes.length ? 'No entities match these filters.' : 'Upload a record to populate the graph.'}</div>}
    </div>
    {entity && <div className="entity-inspector">
      <div><small>{entity.type}</small><h3>{entity.name}</h3></div>
      <div className="entity-details">{Object.entries(entity.properties).map(([key, value]) => <span key={key}><small>{key.replaceAll('_', ' ')}</small> {Array.isArray(value) ? value.join(', ') : value}</span>)}</div>
      <div className="entity-sources">{entity.sources.map((source, index) => <button className="citation" key={index} onClick={() => onSource(source)}><Fingerprint size={13} /> {source.fir_number} · Pg {source.page_number}</button>)}
        {entity.type === 'Person' && <button className="button subtle" onClick={() => onPerson(entity.id)}>Open full dossier</button>}
        {entity.type === 'Case' && <button className="button subtle" onClick={() => onCase(entity.name)}>Open case graph</button>}
      </div>
      <button className="icon-button close-button" aria-label="Close entity details" onClick={() => setSelected(null)}><X size={16} /></button>
    </div>}
    {filterOpen && <div className="legend" aria-label="Entity type filters">
      <div className="name-search">
        <Search size={15} />
        <input aria-label="Find entity by name" value={nameQuery} placeholder="Type a name, e.g. sur…" maxLength={80}
          onChange={(event) => setNameQuery(event.target.value)}
          onFocus={() => setNameFocus(true)} onBlur={() => window.setTimeout(() => setNameFocus(false), 160)} />
        {nameQuery && <button className="icon-button" aria-label="Clear name search" onClick={() => setNameQuery('')}><X size={14} /></button>}
      </div>
      {nameFocus && nameQuery.trim() && <div className="name-results" role="listbox" aria-label="Matching entities">
        {nameMatches.length ? nameMatches.map((node) => <button key={node.id} role="option" aria-selected={selected === node.id}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setSelected(node.id); setNameQuery(''); setNameFocus(false); setPath(null);
            if (node.type === 'Person') onPerson(node.id);
            else if (node.type === 'Case') onCase(node.name);
            else if (node.sources[0]) onSource(node.sources[0]);
          }}>
          <i style={{ background: colors[node.type] }} />
          <span><strong>{node.name}</strong><small>{node.type.replace(/([a-z])([A-Z])/g, '$1 $2')}</small></span>
        </button>) : <p>No entity matches “{nameQuery}”.</p>}
      </div>}
      <div className="legend-types">
        {available.map((type) => <button key={type} aria-pressed={!filters.length || filters.includes(type)} onClick={() =>
          setFilters((values) => values.includes(type) ? values.filter((value) => value !== type) : [...values, type])}>
          <i style={{ background: colors[type] }} />{type.replace(/([a-z])([A-Z])/g, '$1 $2')}
        </button>)}
      </div>
      {filters.length > 0 && <button className="clear" onClick={() => setFilters([])}>Clear filters</button>}
    </div>}
    <div className="graph-caption"><span><i />{caption}</span>
      <span>{diagram.nodes.length} entities · {diagram.edges.length} relationships</span></div>
  </section>;
}
