import asyncio
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
import app
import echo_memory


class MemoryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.old_db = app.DB_PATH
        app.DB_PATH = str(Path(self.temp.name) / "memory.db")
        app.init_db()

    def tearDown(self):
        app.DB_PATH = self.old_db
        self.temp.cleanup()

    def add(self, owner, title, content, tags=()):
        return app.create_memory(app.MemoryInput(owner_id=owner, title=title, content=content, tags=list(tags)))["id"]

    def test_private_shared_relevance_and_old_recall(self):
        wanted = self.add("A01", "Orchard measurements", "The orchard has 17 trees.", ["orchard"])
        self.add("A02", "Private observation", "Orchard secret for another agent.")
        shared = self.add(None, "Village schedule", "The library opens at nine.")
        with app.db() as c:
            for i in range(510):
                echo_memory.remember(c, "A01", f"Routine {i}", "Ordinary activity", "manual", "2099-01-01T00:00:00+00:00")
        with app.db() as c:
            result = echo_memory.retrieve(c, "A01", "orchard measurements", limit=6)
        self.assertEqual(result[0]["id"], wanted)
        self.assertNotIn("A02", [m["owner_id"] for m in result])
        self.assertEqual(app.list_memories("shared", None, "library", 0, 30)["items"][0]["id"], shared)

    def test_messages_notes_and_shared_tasks_are_recorded_once(self):
        app.add_message("A01", "Researcher", "Orchard findings", "A02")
        app.add_message("HUMAN", "You", "Shared village plan", source="human")
        app.add_message("A01", "Researcher", "Ambient talk", "A02", "world")
        agent = app.one("SELECT * FROM agents WHERE id='A01'")
        app.apply_action(agent, {"type": "create_note", "title": "Private note", "content": "Evidence"})
        app.apply_action(agent, {"type": "propose_task", "title": "Shared task", "description": "Review"})
        app.init_db()
        memories = app.list_memories("all", None, "", 0, 100)["items"]
        self.assertEqual(len(memories), 5)
        self.assertEqual({m["owner_id"] for m in memories if m["source"] == "message"}, {None, "A01", "A02"})
        self.assertFalse(any(m["content"] == "Ambient talk" for m in memories))

    def test_delete_export_redaction_and_restart(self):
        with patch.object(app, "API_KEY", "configured-example-secret"):
            mid = self.add("A01", "My note", "Remember configured-example-secret", ["test"])
            self.add(None, "Shared", "Public information")
            exported = json.loads(app.export_memories("all", None, "").body)
            self.assertNotIn("configured-example-secret", json.dumps(exported))
            self.assertIn("[redacted]", json.dumps(exported))
            app.delete_memory(mid)
            app.init_db()
            self.assertEqual(app.list_memories("agent", "A01", "", 0, 30)["items"], [])
            with self.assertRaises(HTTPException):
                app.delete_memory(mid)
            self.assertEqual(len(json.loads(app.export_memories("all", None, "").body)["memories"]), 1)

    def test_backfill_does_not_resurrect_deleted_memory(self):
        app.add_message("A01", "Researcher", "Historic observation", "A02")
        with app.db() as c:
            c.execute("DELETE FROM memories")
            c.execute("DELETE FROM settings WHERE key='stage3_memory_imported'")
        app.init_db()
        records = app.list_memories("agent", "A01", "", 0, 30)["items"]
        self.assertEqual(len(records), 1)
        app.delete_memory(records[0]["id"])
        app.init_db()
        self.assertEqual(app.list_memories("agent", "A01", "", 0, 30)["items"], [])

    def test_recall_reaches_gemini_and_demo(self):
        self.add("A01", "Orchard", "The orchard has 17 trees.")
        app.add_message("HUMAN", "You", "What do you remember about the orchard?", "A01", "human")
        with patch.object(app, "API_KEY", ""), patch.object(app.asyncio, "sleep", new_callable=AsyncMock):
            asyncio.run(app.run_cycle(force=True))
        reply = app.one("SELECT * FROM messages WHERE reply_to_id IS NOT NULL ORDER BY id LIMIT 1")
        self.assertIn("17 trees", reply["content"])
        agent = app.one("SELECT * FROM agents WHERE id='A01'")
        with app.db() as c:
            memories = echo_memory.retrieve(c, "A01", "orchard")
        with patch.object(app, "API_KEY", "test-key"), patch("google.genai.Client") as client:
            client.return_value.models.generate_content.return_value = SimpleNamespace(text='{"type":"idle"}')
            asyncio.run(app.gemini_plan(agent, "Orchard", "", memories=memories))
        prompt = client.return_value.models.generate_content.call_args.kwargs["contents"]
        self.assertIn("17 trees", prompt)

    def test_invalid_owner_and_scope(self):
        with self.assertRaises(HTTPException):
            self.add("unknown", "Title", "Content")
        with self.assertRaises(HTTPException):
            app.list_memories("agent", None, "", 0, 30)


if __name__ == "__main__":
    unittest.main()
