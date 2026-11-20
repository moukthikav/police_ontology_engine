"""Build small, purpose-specific graph views so the explorer never renders the whole store."""

import json

from services import normalizer


def _unique(items):
    seen, result = set(), []
    for item in items:
        key = json.dumps(item, sort_keys=True)
        if key not in seen:
            seen.add(key)
            result.append(item)
    return result


def _group_cases(nodes, case_of):
    """Collapse FIR and case-diary nodes that belong to the same case number."""
    members = {}
    for node in nodes.values():
        if node["type"] != "Case":
            continue
        keys = sorted({case_of.get(source["doc_id"], node["name"]) for source in node["sources"]})
        # A Case node is named after its FIR number. Only fall back to the parent
        # FIR when the document itself carries a generic identifier.
        if node["name"].startswith("FIR-"):
            key = node["name"]
        else:
            key = keys[0] if keys else node["name"]
        members.setdefault(key, []).append(node)
    groups, representative = {}, {}
    for key, rows in members.items():
        rows.sort(key=lambda node: (node["name"] != key, node["name"]))
        lead = rows[0]
        sources = _unique([source for row in rows for source in row["sources"]])
        groups[key] = {
            **lead,
            "sources": sources,
            "properties": {**lead["properties"], "documents": str(len({source["doc_id"] for source in sources}))},
        }
        for row in rows:
            representative[row["id"]] = lead["id"]
    return groups, representative


def _degree(edges):
    counts = {}
    for edge in edges:
        counts[edge["source"]] = counts.get(edge["source"], 0) + 1
        counts[edge["target"]] = counts.get(edge["target"], 0) + 1
    return counts


def build_graph_view(store, mode="summary", case_number=None, person_id=None, types=None, depth=2, limit=250):
    with store.lock:
        nodes = dict(store.nodes)
        edges = list(store.edges.values())
        documents = dict(store.documents)

    # Only FIR/case-diary documents define cases. Jail and social exports link to
    # existing cases and must not appear as cases of their own.
    case_of = {
        key: normalizer.case_number(doc) for key, doc in documents.items()
        if normalizer.case_number(doc).startswith("FIR-")
    }
    wanted = {value.strip() for value in (types or "").split(",") if value.strip()} or None
    limit = max(20, min(int(limit or 250), 600))
    depth = max(1, min(int(depth or 2), 4))

    def keep(node):
        return wanted is None or node["type"] in wanted

    def trim(selected_nodes, selected_edges, stats):
        if len(selected_nodes) > limit:
            degree = _degree(selected_edges)
            ordered = sorted(
                selected_nodes.values(),
                key=lambda node: (node["type"] != "Case", -degree.get(node["id"], 0), node["name"]),
            )[:limit]
            selected_nodes = {node["id"]: node for node in ordered}
        selected_edges = [
            edge for edge in selected_edges
            if edge["source"] in selected_nodes and edge["target"] in selected_nodes
        ]
        stats.update(nodes=len(selected_nodes), edges=len(selected_edges))
        return {"mode": mode, "nodes": list(selected_nodes.values()), "edges": selected_edges, "stats": stats}

    if mode == "summary":
        groups, representative = _group_cases(nodes, case_of)
        counts = {key: {"entities": 0, "people": 0, "vehicles": 0} for key in groups}
        for node in nodes.values():
            if node["type"] == "Case":
                continue
            keys = {case_of.get(source["doc_id"]) for source in node["sources"] if case_of.get(source["doc_id"])}
            for key in keys:
                if key in counts:
                    counts[key]["entities"] += 1
                    counts[key]["people"] += node["type"] == "Person"
                    counts[key]["vehicles"] += node["type"] == "Vehicle"
        summary = {}
        for key, group in groups.items():
            summary[key] = {
                **group,
                "name": key,
                "properties": {
                    **group["properties"],
                    "entities": str(counts[key]["entities"]),
                    "people": str(counts[key]["people"]),
                    "vehicles": str(counts[key]["vehicles"]),
                },
            }
        key_id = {key: group["id"] for key, group in summary.items()}
        selected_edges = []
        for edge in edges:
            if edge["type"] != "RELATED_TO_CASE":
                continue
            left, right = representative.get(edge["source"]), representative.get(edge["target"])
            if left and right and left != right:
                selected_edges.append({**edge, "source": left, "target": right})

        shared = {}
        for node in nodes.values():
            if node["type"] not in {"Person", "Vehicle"}:
                continue
            keys = {case_of.get(source["doc_id"]) for source in node["sources"] if case_of.get(source["doc_id"])}
            if len(keys) < 2:
                continue
            ordered = sorted(keys)
            for index, left in enumerate(ordered):
                for right in ordered[index + 1:]:
                    if left not in key_id or right not in key_id:
                        continue
                    entry = shared.setdefault((left, right, node["type"]), {"names": set(), "source": node["sources"][0]})
                    entry["names"].add(node["name"])
        for (left, right, kind), entry in shared.items():
            selected_edges.append({
                "id": f"SHARED-{kind}-{key_id[left]}-{key_id[right]}",
                "source": key_id[left],
                "target": key_id[right],
                "type": "SHARED_PERSON" if kind == "Person" else "SHARED_VEHICLE",
                "citation": entry["source"],
                "confidence": 1,
                "label": ", ".join(sorted(entry["names"])[:4]),
            })
        return trim({group["id"]: group for group in summary.values()}, selected_edges, {
            "cases": len(summary),
            "shared_links": len(shared),
            "total_nodes": len(nodes),
            "total_documents": len(documents),
        })

    if mode == "case":
        number = (case_number or "").strip()
        if not number:
            return {"mode": mode, "nodes": [], "edges": [], "stats": {"error": "case_number is required"}}
        allowed = {key for key, value in case_of.items() if value == number}
        groups, representative = _group_cases(nodes, case_of)
        selected_nodes = {
            key: node for key, node in nodes.items()
            if any(source["doc_id"] in allowed for source in node["sources"])
        }
        selected_edges = [edge for edge in edges if edge["citation"]["doc_id"] in allowed]
        for edge in selected_edges:
            if edge["type"] != "RELATED_TO_CASE":
                continue
            for key in (edge["source"], edge["target"]):
                if key in nodes:
                    selected_nodes.setdefault(key, nodes[key])
        if number in groups:
            selected_nodes[groups[number]["id"]] = groups[number]
        collapsed = {}
        for node in selected_nodes.values():
            if node["type"] == "Case":
                keys = {case_of.get(source["doc_id"]) for source in node["sources"] if case_of.get(source["doc_id"])}
                group_key = node["name"] if node["name"].startswith("FIR-") else (sorted(keys)[0] if keys else "")
                group = groups.get(group_key)
                collapsed[group["id"] if group else node["id"]] = group or node
            else:
                collapsed[node["id"]] = node
        remapped = []
        seen = set()
        for edge in selected_edges:
            left = representative.get(edge["source"], edge["source"])
            right = representative.get(edge["target"], edge["target"])
            if left == right or left not in collapsed or right not in collapsed:
                continue
            value = {**edge, "source": left, "target": right}
            if value["id"] not in seen:
                seen.add(value["id"])
                remapped.append(value)
        filtered = {key: node for key, node in collapsed.items() if keep(node)}
        return trim(filtered, remapped, {"case": number, "documents": len(allowed)})

    if mode == "person":
        if person_id not in nodes:
            return {"mode": mode, "nodes": [], "edges": [], "stats": {"error": "person not found"}}
        seen = {person_id}
        frontier = [(person_id, 0)]
        selected_edges, edge_ids = [], set()
        while frontier:
            current, distance = frontier.pop(0)
            if distance >= depth:
                continue
            for edge in edges:
                if current not in (edge["source"], edge["target"]):
                    continue
                if edge["id"] not in edge_ids:
                    edge_ids.add(edge["id"])
                    selected_edges.append(edge)
                neighbour = edge["target"] if edge["source"] == current else edge["source"]
                if neighbour in seen:
                    continue
                seen.add(neighbour)
                # A case is a hub: show it, but do not pull its whole subgraph in.
                if nodes.get(neighbour, {}).get("type") != "Case":
                    frontier.append((neighbour, distance + 1))
        selected_nodes = {key: nodes[key] for key in seen if key in nodes}
        filtered = {key: node for key, node in selected_nodes.items() if keep(node)}
        return trim(filtered, selected_edges, {"person": nodes[person_id]["name"], "depth": depth})

    # mode == "all": explicit opt-in, still capped.
    selected_nodes = {key: node for key, node in nodes.items() if keep(node)}
    return trim(selected_nodes, edges, {"total_nodes": len(nodes), "total_documents": len(documents)})
