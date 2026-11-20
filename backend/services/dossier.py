"""Aggregate every recorded fact about one person across cases, custody and social sources.

The dossier is deliberately descriptive: it reports what each source says and keeps
the citation for every item. It does not score dangerousness or infer guilt.
"""

import json

CASE_ROLES = {
    "ACCUSED_IN": "accused",
    "SUSPECT_IN": "suspect",
    "VICTIM_IN": "victim",
    "WITNESS_IN": "witness",
    "ASSOCIATED_WITH": "complainant or associate",
}
PERSON_LINKS = {
    "KNOWS": "known associate",
    "CO_ACCUSED_WITH": "co-accused",
    "RELATIVE_OF": "relative",
}
VEHICLE_LINKS = {"OWNS_VEHICLE": "owns", "USED_VEHICLE": "used"}


def _unique_citations(items):
    seen, result = set(), []
    for item in items:
        if not item:
            continue
        key = json.dumps(item, sort_keys=True)
        if key in seen:
            continue
        seen.add(key)
        result.append(item)
    return result


def _edge_citation(edge):
    return edge.get("citation")


def person_dossier(store, person_id):
    """Return a JSON-serialisable dossier, or None when the id is not a person."""
    with store.lock:
        person = store.nodes.get(person_id)
        if person is None or person["type"] != "Person":
            return None
        nodes = dict(store.nodes)
        edges = list(store.edges.values())
        documents = dict(store.documents)

    def other(edge, key):
        return edge["target"] if edge["source"] == key else edge["source"]

    touching = [edge for edge in edges if person_id in (edge["source"], edge["target"])]

    cases, case_ids = [], set()
    for edge in touching:
        if edge["type"] not in CASE_ROLES:
            continue
        case = nodes.get(other(edge, person_id))
        if case is None or case["type"] != "Case" or case["id"] in case_ids:
            continue
        case_ids.add(case["id"])
        cases.append({
            "id": case["id"],
            "number": case["name"],
            "role": CASE_ROLES[edge["type"]],
            "citation": _edge_citation(edge),
            "date_registered": case["properties"].get("date_registered", ""),
            "police_station": case["properties"].get("police_station", ""),
        })
    cases.sort(key=lambda row: (row["date_registered"] or "9999", row["number"]))

    custody, custody_ids = [], set()
    for edge in touching:
        if edge["type"] != "HELD_IN":
            continue
        record = nodes.get(edge["target"])
        if record is None or record["id"] in custody_ids:
            continue
        custody_ids.add(record["id"])
        related = [nodes[item["target"]]["name"] for item in edges
                   if item["type"] == "CUSTODY_FOR" and item["source"] == record["id"] and item["target"] in nodes]
        facility = next((nodes[item["target"]]["name"] for item in edges
                         if item["type"] == "AT_FACILITY" and item["source"] == record["id"] and item["target"] in nodes), "")
        custody.append({
            "id": record["id"],
            "prisoner_id": record["properties"].get("prisoner_id", ""),
            "facility": facility or record["properties"].get("facility", ""),
            "status": record["properties"].get("status", ""),
            "block": record["properties"].get("block", ""),
            "custody_type": record["properties"].get("custody_type", ""),
            "admission_date": record["properties"].get("admission_date", ""),
            "release_date": record["properties"].get("release_date", ""),
            "offences": record["properties"].get("offences", []),
            "cases": sorted(set(related)),
            "remarks": record["properties"].get("remarks", ""),
            "citation": _edge_citation(edge),
        })
    custody.sort(key=lambda row: (row["admission_date"] or "9999", row["prisoner_id"]))

    accounts, account_ids, posts, post_ids = [], set(), [], set()
    for edge in touching:
        if edge["type"] != "OWNS_ACCOUNT":
            continue
        account = nodes.get(edge["target"])
        if account is None or account["id"] in account_ids:
            continue
        account_ids.add(account["id"])
        account_posts = []
        for posted in edges:
            if posted["type"] != "POSTED" or posted["source"] != account["id"]:
                continue
            post = nodes.get(posted["target"])
            if post is None:
                continue
            references = []
            for reference in edges:
                if reference["source"] != post["id"] or not reference["type"].startswith("REFERENCES_"):
                    continue
                target = nodes.get(reference["target"])
                if target:
                    references.append({"type": target["type"], "name": target["name"], "id": target["id"]})
            entry = {
                "id": post["id"],
                "platform": post["properties"].get("platform", account["properties"].get("platform", "")),
                "posted_at": post["properties"].get("posted_at", ""),
                "text": post["properties"].get("text", ""),
                "location_tag": post["properties"].get("location_tag", ""),
                "url": post["properties"].get("url", ""),
                "references": references,
                "citation": _edge_citation(posted),
            }
            account_posts.append(entry)
            if post["id"] not in post_ids:
                post_ids.add(post["id"])
                posts.append(entry)
        accounts.append({
            "id": account["id"],
            "platform": account["properties"].get("platform", ""),
            "handle": account["properties"].get("handle", ""),
            "display_name": account["properties"].get("display_name", ""),
            "email": account["properties"].get("email", ""),
            "phone": account["properties"].get("phone", ""),
            "created_at": account["properties"].get("created_at", ""),
            "url": account["properties"].get("url", ""),
            "post_count": len(account_posts),
            "posts": sorted(account_posts, key=lambda row: row["posted_at"], reverse=True),
            "citation": _edge_citation(edge),
        })

    # Posts that tag this person from another account.
    for edge in edges:
        if edge["type"] != "REFERENCES_PERSON" or edge["target"] != person_id:
            continue
        post = nodes.get(edge["source"])
        if post is None or post["id"] in post_ids:
            continue
        post_ids.add(post["id"])
        posts.append({
            "id": post["id"],
            "platform": post["properties"].get("platform", ""),
            "posted_at": post["properties"].get("posted_at", ""),
            "text": post["properties"].get("text", ""),
            "location_tag": post["properties"].get("location_tag", ""),
            "url": post["properties"].get("url", ""),
            "references": [{"type": "Person", "name": person["name"], "id": person_id}],
            "tagged": True,
            "citation": _edge_citation(edge),
        })
    posts.sort(key=lambda row: row["posted_at"], reverse=True)
    accounts.sort(key=lambda row: (row["platform"], row["handle"]))

    vehicles, vehicle_ids = [], set()
    for edge in touching:
        if edge["type"] not in VEHICLE_LINKS:
            continue
        vehicle = nodes.get(other(edge, person_id))
        if vehicle is None or vehicle["id"] in vehicle_ids:
            continue
        vehicle_ids.add(vehicle["id"])
        vehicles.append({
            "id": vehicle["id"],
            "reg_no": vehicle["name"],
            "relationship": VEHICLE_LINKS[edge["type"]],
            "properties": vehicle["properties"],
            "citation": _edge_citation(edge),
        })

    associates, associate_ids = [], set()
    for edge in touching:
        if edge["type"] not in PERSON_LINKS:
            continue
        associate = nodes.get(other(edge, person_id))
        if associate is None or associate["type"] != "Person" or associate["id"] in associate_ids:
            continue
        associate_ids.add(associate["id"])
        associates.append({
            "id": associate["id"],
            "name": associate["name"],
            "relationship": PERSON_LINKS[edge["type"]],
            "aliases": associate["properties"].get("aliases", []),
            "citation": _edge_citation(edge),
        })

    # Vehicles and people named in this person's own posts belong to the recorded
    # digital footprint even when no direct graph edge exists.
    for post in posts:
        if post.get("tagged"):
            continue
        for reference in post.get("references", []):
            target = nodes.get(reference["id"])
            if target is None:
                continue
            if target["type"] == "Vehicle" and target["id"] not in vehicle_ids:
                vehicle_ids.add(target["id"])
                vehicles.append({
                    "id": target["id"],
                    "reg_no": target["name"],
                    "relationship": "referenced in own social post",
                    "properties": target["properties"],
                    "citation": post["citation"],
                })
            elif (target["type"] == "Person" and target["id"] != person_id
                  and target["id"] not in associate_ids):
                associate_ids.add(target["id"])
                associates.append({
                    "id": target["id"],
                    "name": target["name"],
                    "relationship": "mentioned in own social post",
                    "aliases": target["properties"].get("aliases", []),
                    "citation": post["citation"],
                })

    relevant = {person_id, *case_ids, *custody_ids, *account_ids, *post_ids, *vehicle_ids, *associate_ids}
    locations = {}
    for edge in edges:
        if edge["source"] not in relevant and edge["target"] not in relevant:
            continue
        for key in (edge["source"], edge["target"]):
            node = nodes.get(key)
            if node and node["type"] == "Location":
                locations[node["id"]] = {
                    "id": node["id"],
                    "name": node["name"],
                    "properties": node["properties"],
                    "citation": _edge_citation(edge),
                }

    timeline = []
    for case in cases:
        timeline.append({
            "date": case["date_registered"], "kind": "case",
            "title": f"Case {case['number']}",
            "detail": f"Recorded as {case['role']}",
            "citation": case["citation"],
        })
    for record in custody:
        if record["admission_date"]:
            timeline.append({
                "date": record["admission_date"], "kind": "custody",
                "title": f"Admitted to {record['facility'] or 'custody'}",
                "detail": f"{record['custody_type'] or 'Custody'} · {record['status']}",
                "citation": record["citation"],
            })
        if record["release_date"]:
            timeline.append({
                "date": record["release_date"], "kind": "release",
                "title": f"Released from {record['facility'] or 'custody'}",
                "detail": record["status"],
                "citation": record["citation"],
            })
    for post in posts:
        if post["posted_at"]:
            timeline.append({
                "date": post["posted_at"], "kind": "social",
                "title": f"{post['platform']} post",
                "detail": post["text"][:180],
                "citation": post["citation"],
            })
    timeline.sort(key=lambda row: (row["date"] or "9999", row["kind"]))

    citations = _unique_citations([
        *person["sources"],
        *(_edge_citation(edge) for edge in touching),
        *(case["citation"] for case in cases),
        *(record["citation"] for record in custody),
        *(account["citation"] for account in accounts),
        *(post["citation"] for post in posts),
        *(vehicle["citation"] for vehicle in vehicles),
        *(associate["citation"] for associate in associates),
        *(location["citation"] for location in locations.values()),
    ])

    gaps = []
    if not person["properties"].get("phone"):
        gaps.append("No phone number is recorded for this person.")
    if not custody:
        gaps.append("No jail or custody record is indexed.")
    if not accounts:
        gaps.append("No social-media account is indexed.")
    if any(not case["date_registered"] for case in cases):
        gaps.append("Some linked cases have no indexed registration date.")

    return {
        "person": {
            "id": person["id"],
            "name": person["name"],
            "aliases": person["properties"].get("aliases", []),
            "properties": person["properties"],
            "sources": person["sources"],
        },
        "summary": {
            "cases": len(cases),
            "custody_records": len(custody),
            "accounts": len(accounts),
            "posts": len(posts),
            "vehicles": len(vehicles),
            "associates": len(associates),
            "locations": len(locations),
        },
        "cases": cases,
        "custody": custody,
        "digital": {"accounts": accounts, "posts": posts},
        "vehicles": vehicles,
        "associates": associates,
        "locations": list(locations.values()),
        "timeline": timeline,
        "citations": citations,
        "gaps": gaps,
    }


def dossier_answer(dossier):
    """A deterministic narrative used when no model is configured or asked for everything."""
    person = dossier["person"]
    summary = dossier["summary"]
    lines = [
        f"{person['name']} appears in {summary['cases']} indexed case record"
        f"{'' if summary['cases'] == 1 else 's'}"
        + (": " + ", ".join(case["number"] for case in dossier["cases"]) + "." if dossier["cases"] else ".")
    ]
    if person["aliases"]:
        lines.append("Aliases on record: " + ", ".join(person["aliases"]) + ".")
    if dossier["cases"]:
        roles = "; ".join(f"{case['number']} as {case['role']}" for case in dossier["cases"])
        lines.append("Recorded roles: " + roles + ".")
    if dossier["custody"]:
        lines.append("Custody history: " + "; ".join(
            f"{record['prisoner_id'] or 'record'} at {record['facility'] or 'facility unknown'}"
            f" ({record['status'] or 'status unknown'}"
            + (f", admitted {record['admission_date']}" if record["admission_date"] else "")
            + (f", released {record['release_date']}" if record["release_date"] else "")
            + ")"
            for record in dossier["custody"]
        ) + ".")
    if dossier["digital"]["accounts"]:
        lines.append("Digital footprint: " + "; ".join(
            f"{account['platform']} {account['handle']} with {account['post_count']} indexed post"
            f"{'' if account['post_count'] == 1 else 's'}"
            for account in dossier["digital"]["accounts"]
        ) + ".")
    if dossier["vehicles"]:
        lines.append("Vehicles: " + "; ".join(
            f"{vehicle['reg_no']} ({vehicle['relationship']})" for vehicle in dossier["vehicles"]
        ) + ".")
    if dossier["associates"]:
        lines.append("Associates: " + "; ".join(
            f"{associate['name']} ({associate['relationship']})" for associate in dossier["associates"]
        ) + ".")
    if dossier["locations"]:
        lines.append("Locations: " + ", ".join(location["name"] for location in dossier["locations"]) + ".")
    if dossier["gaps"]:
        lines.append("Gaps: " + " ".join(dossier["gaps"]))
    lines.append("Every item above is attributed to a source record; open a citation to inspect the original lines.")
    return "\n\n".join(lines)
