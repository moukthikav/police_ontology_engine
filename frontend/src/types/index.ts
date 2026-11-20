export const entityTypes = ['Person', 'Case', 'Crime', 'Location', 'Vehicle', 'Organisation', 'Evidence', 'PoliceStation', 'OffenceSection', 'TimeWindow', 'JailRecord', 'SocialAccount', 'SocialPost'] as const;
export type EntityType = typeof entityTypes[number];

export interface Citation {
  doc_id: string;
  fir_number: string;
  page_number: number;
  line_start: number;
  line_end: number;
  verbatim_quote: string;
}

export interface Entity {
  id: string;
  type: EntityType;
  name: string;
  properties: Record<string, string | string[]>;
  sources: Citation[];
}
export interface Relation { id: string; source: string; target: string; type: string; citation: Citation; confidence: number }
export interface Graph { nodes: Entity[]; edges: Relation[] }
export interface Status {
  storage: string;
  database: string | null;
  reason: string;
  embedding_model: string;
  llm_configured: boolean;
  total_nodes: number;
  total_documents: number;
  cross_case_links: number;
  pending_reviews: number;
}
export interface RecordDocument {
  doc_id: string;
  fir_number: string;
  file_name: string;
  file_hash_sha256: string;
  document_type: string;
  police_station: string;
  pages: string[][];
  demo: boolean;
}
export interface Candidate {
  id: string; name: string; score: number; reasons: string[]; cases: string[]; stations: string[];
}
export interface ChatTurn { question: string; result: SearchResult }
export interface SearchResult {
  resolution?: 'answer' | 'clarify' | 'confirm' | 'dossier';
  pending_question?: string;
  person_id?: string;
  dossier?: PersonDossier;
  candidates?: Candidate[];
  answer: string;
  citations: Citation[];
  matched_subgraph: Graph;
  cypher_executed: string | null;
  top_k_chunks: (Citation & { chunk_id: string; text: string; score: number; cosine?: number | null })[];
  graph_mode: string;
}
export interface Review {
  review_id: string;
  entity_type: EntityType;
  source_entity: Entity;
  target_entity: Entity;
  confidence_score: number;
  match_rationale: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
}
export interface UploadResult {
  doc_id: string;
  fir_number: string;
  case_id: string | null;
  nodes_extracted: number;
  edges_extracted: number;
  cross_case_links_found: number;
  hitl_flagged: number;
  duplicate: boolean;
}
export interface Job { status: 'running' | 'complete' | 'failed'; stage: string; result?: UploadResult; error?: string }

export type GraphViewMode = 'summary' | 'case' | 'person' | 'all';
export interface GraphView extends Graph {
  mode: GraphViewMode;
  stats: Record<string, string | number>;
}

export interface DossierCase {
  id: string; number: string; role: string; date_registered: string; police_station: string; citation: Citation;
}
export interface DossierCustody {
  id: string; prisoner_id: string; facility: string; status: string; block: string; custody_type: string;
  admission_date: string; release_date: string; offences: string[]; cases: string[]; remarks: string; citation: Citation;
}
export interface DossierPost {
  id: string; platform: string; posted_at: string; text: string; location_tag: string; url: string;
  references: { type: EntityType; name: string; id: string }[]; tagged?: boolean; citation: Citation;
}
export interface DossierAccount {
  id: string; platform: string; handle: string; display_name: string; email: string; phone: string;
  created_at: string; url: string; post_count: number; posts: DossierPost[]; citation: Citation;
}
export interface DossierVehicle {
  id: string; reg_no: string; relationship: string; properties: Record<string, string | string[]>; citation: Citation;
}
export interface DossierAssociate {
  id: string; name: string; relationship: string; aliases: string[]; citation: Citation;
}
export interface DossierLocation {
  id: string; name: string; properties: Record<string, string | string[]>; citation: Citation;
}
export interface DossierTimeline {
  date: string; kind: string; title: string; detail: string; citation: Citation;
}
export interface PersonDossier {
  person: { id: string; name: string; aliases: string[]; properties: Record<string, string | string[]>; sources: Citation[] };
  summary: { cases: number; custody_records: number; accounts: number; posts: number; vehicles: number; associates: number; locations: number };
  cases: DossierCase[];
  custody: DossierCustody[];
  digital: { accounts: DossierAccount[]; posts: DossierPost[] };
  vehicles: DossierVehicle[];
  associates: DossierAssociate[];
  locations: DossierLocation[];
  timeline: DossierTimeline[];
  citations: Citation[];
  gaps: string[];
}
