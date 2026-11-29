# Changes applied

All data is synthetic. No real social-media content was collected or scraped.
No `.env` file was read or modified.

## New sample dataset (`dataset/`)

- `firs/` — 8 fictional FIRs, 12 pages each, as `.txt` and `.pdf`.
- `jail/jail_records.json` — 6 fictional custody records with FIR links.
- `social/social_profiles.json` — 5 fictional profiles with 40 posts total.
  Posts mention people, vehicles and locations, all fabricated.

## Backend

- `schemas/ontology.py` — added entity types `JailRecord`, `SocialAccount`,
  `SocialPost`; added relationships `HELD_IN`, `CUSTODY_FOR`, `AT_FACILITY`,
  `OWNS_ACCOUNT`, `POSTED`, `REFERENCES_PERSON`, `REFERENCES_VEHICLE`,
  `REFERENCES_LOCATION`.
- `services/ingestion_pipeline.py`
  - accepts `.json` uploads; converts each jail/social record into a citable
    page so all facts keep page numbers and verbatim quotes;
  - extracts custody and social facts deterministically without an LLM;
  - records `date_registered` from FIR text;
  - fixed the LLM batch loop abandoning remaining pages after one failure
    (`break` -> `continue`).
- `services/dossier.py` (new) — aggregates every recorded fact about a person:
  cases and roles, custody, accounts and posts, vehicles, associates,
  locations, a dated timeline, gaps and citations.
- `services/graph_view.py` (new) — bounded graph views: `summary` (case index),
  `case`, `person` (on demand), and `all`.
- `services/graphrag_engine.py` — "everything about X" / dossier / profile
  questions resolve directly to the person dossier instead of an LLM answer.
- `services/entity_resolution.py` — a mismatched phone number lowers match
  confidence instead of scoring the candidate as zero.
- `services/llm_client.py` — removed the `:free`-only model filter so any
  configured model can be used.
- `database/neo4j_db.py` — Neo4j vector search no longer double-converts the
  cosine score.
- `main.py` — added `GET /api/graph/view` and `GET /api/persons/{id}/dossier`;
  upload now accepts `.json`.
  (`/api/status` already held the store lock in this checkout.)
- `requirements.txt` — added `httpx`.

## Frontend

- `types/index.ts` — types for new entities, graph views and person dossiers.
- `api/client.ts` — methods for `/api/graph/view` and the dossier endpoint.
- `Navbar.tsx` — added the `chat` navigation view.
- `App.tsx` — chat is now its own full page; case and person links open scoped
  graph views; person nodes, entity chips and chat candidates open a dossier
  drawer; "Ask about this person" pre-fills the chat page.
- `GraphExplorer.tsx` — case-first views with a case index by default, an
  "All records" option, on-demand person networks, filters and path finding.
- `SearchChatPanel.tsx` — full-page chat layout with dossier summaries and
  inline person/case actions; revised empty-state guidance.
- `PersonDossier.tsx` (new) — dossier drawer with every recorded section,
  citations, case links and timeline.
- `styles.css` — styles for the chat page, dossier drawer and responsive rules.

## Documentation

- `README.md` — fixed the broken install command, updated first-run/model
  guidance, and documents the new dataset and dossier/graph-view features.
- `CHANGES.md` — this file.

## UI refinements (follow-up)

- `styles.css` — replaced the green/amber palette throughout with a calm blue
  theme: light and dark shells, sidebar, primary buttons, graph canvas,
  citations, source viewer and dialogs.
- `App.tsx` — the chat panel is no longer embedded in the workspace; it only
  renders on the Chat view. The workspace is now a single full-width graph.

## Navigation and discovery (follow-up)

- `Navbar.tsx` / `App.tsx` — added **Connections** and **Uploads** views; the
  header's **Upload document** button now opens the Uploads page.
- `Uploads.tsx` (new) — dedicated full-page upload area with drag-and-drop,
  document type, police station, progress stages and a sample-data guide.
  Accepts PDF, TXT and JSON.
- `Connections.tsx` (new) — pick any two people and trace the shortest recorded
  path between them across all cases, custody, social posts and vehicles, even
  when they are not named in the same case. Shows each relationship and its
  citation, with dossier/case shortcuts.
- `GraphExplorer.tsx` — the Filters panel now has a searchable name box; typing
  a fragment (e.g. `sur`) lists matching entities with their type, and selecting
  one opens its dossier, case graph or source.
- Graph edge and background colours switched to blue to match the theme.

## Verification

- `python -m compileall -q backend` — OK.
- `python -m unittest discover -s tests -v` — 7 tests pass.
- `npm run build` (includes `tsc --noEmit`) — OK.
- End-to-end ingestion of all 10 documents, dossier, graph views and dossier
  intent routing was exercised against a temporary local database.

## Deliberate deviations

- The target checkout did not contain `cross_case_people.py`, `Cases.tsx` or
  `Uploads.tsx`; those were not added or imported.
- `/api/status` already used `with store.lock:`, so no duplicate lock was added.

## Additional jail/social sample datasets (follow-up)

- `dataset/jail/` — three paired `.txt`/`.pdf` custody registers with labelled
  `Prisoner ID`, `Facility`, `FIR`, custody and offence fields. The original
  `jail_records.json` is retained.
- `dataset/social/` — three paired `.txt`/`.pdf` platform exports with labelled
  profile fields and posts carrying timestamps, locations, mentions, vehicles
  and URLs. The original `social_profiles.json` is retained.
- `services/ingestion_pipeline.py` — `parse_upload()` now accepts the selected
  document type. Jail and social PDF/TXT uploads are converted into the same
  structured record index used by JSON exports, so custody and social facts are
  extracted deterministically without an LLM. Ordinary FIR PDF/TXT uploads are
  unchanged.
- `Uploads.tsx` — sample-data guide mentions the new PDF/TXT formats.
- `README.md` — documents the expanded sample dataset and the document-type
  selection requirement.
- `tests/test_structured_uploads.py` — covers PDF/TXT parsing of jail and social
  records and end-to-end creation of custody/social graph facts.
