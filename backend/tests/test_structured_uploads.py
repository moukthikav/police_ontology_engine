import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from database.neo4j_db import Store
from services.ingestion_pipeline import ingest, parse_upload

ROOT = Path(__file__).resolve().parents[2] / "dataset"


class StructuredUploadTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.store = Store()
        with patch("config.LOCAL_DB_PATH", Path(temporary.name) / "pole.sqlite3"):
            self.store.connect()
        self.addCleanup(self.store.close)
        patch(
            "services.ingestion_pipeline.embedder.passage_vectors",
            side_effect=lambda chunks, _documents: [[0.0] * 384 for _ in chunks],
        ).start()
        patch("services.ingestion_pipeline.embedder.mode", return_value="test").start()
        self.addCleanup(patch.stopall)

    @staticmethod
    def data(relative):
        return (ROOT / relative).read_bytes()

    def test_jail_pdf_is_parsed_into_labelled_records(self):
        relative = "jail/JAIL-ANANTAPUR-2026-custody-register.pdf"
        pages, index = parse_upload("jail.pdf", self.data(relative), "Jail Record")
        self.assertEqual(len(pages), 3)
        self.assertEqual(len(index), 3)
        self.assertTrue(all(entry["kind"] == "jail" for entry in index))
        self.assertEqual(index[0]["data"]["prisoner_id"], "PR-2025-0417")
        self.assertEqual(index[0]["data"]["facility"], "Anantapur District Jail")
        self.assertIn("FIR-104/2025", index[0]["data"]["fir_numbers"])

    def test_social_pdf_is_parsed_into_profiles_and_posts(self):
        relative = "social/SOCIAL-INSTAGRAM-2026-export.pdf"
        pages, index = parse_upload("social.pdf", self.data(relative), "Social Media")
        self.assertEqual(len(pages), 2)
        self.assertEqual(len(index), 2)
        self.assertTrue(all(entry["kind"] == "social" for entry in index))
        self.assertEqual(index[0]["data"]["handle"], "@suri_nightrider")
        self.assertEqual(len(index[0]["data"]["posts"]), 4)
        self.assertEqual(len(index[0]["post_lines"]), 4)
        self.assertEqual(index[0]["data"]["posts"][0]["vehicles"], ["AP 02 AB 1234"])

    def test_jail_pdf_ingestion_creates_custody_graph(self):
        relative = "jail/JAIL-ANANTAPUR-2026-custody-register.pdf"
        ingest(self.store, "jail.pdf", self.data(relative), document_type="Jail Record", demo=True)
        types = [node["type"] for node in self.store.nodes.values()]
        edges = {edge["type"] for edge in self.store.edges.values()}
        self.assertEqual(types.count("JailRecord"), 3)
        self.assertIn("HELD_IN", edges)
        self.assertIn("CUSTODY_FOR", edges)
        self.assertIn("AT_FACILITY", edges)

    def test_social_pdf_ingestion_creates_account_and_post_graph(self):
        relative = "social/SOCIAL-INSTAGRAM-2026-export.pdf"
        ingest(self.store, "social.pdf", self.data(relative), document_type="Social Media", demo=True)
        types = [node["type"] for node in self.store.nodes.values()]
        edges = {edge["type"] for edge in self.store.edges.values()}
        self.assertEqual(types.count("SocialAccount"), 2)
        self.assertEqual(types.count("SocialPost"), 8)
        self.assertIn("OWNS_ACCOUNT", edges)
        self.assertIn("POSTED", edges)
        self.assertIn("REFERENCES_VEHICLE", edges)


if __name__ == "__main__":
    unittest.main()
