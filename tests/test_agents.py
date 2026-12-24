import asyncio
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import app


class AgentTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.old_db = app.DB_PATH
        app.DB_PATH = str(Path(self.temp.name) / "agents.db")
        app.init_db()

    def tearDown(self):
        app.DB_PATH = self.old_db
        self.temp.cleanup()

    def test_demo_collaboration_settles_without_duplicate_work(self):
        with patch.object(app, "API_KEY", ""), patch.object(app.asyncio, "sleep", new_callable=AsyncMock):
            for _ in range(6):
                asyncio.run(app.run_cycle(force=True))
            counts = [len(app.rows(f"SELECT * FROM {table}")) for table in ("messages", "notes", "projects", "tasks")]
            asyncio.run(app.run_cycle(force=True))
            self.assertEqual(counts, [len(app.rows(f"SELECT * FROM {table}")) for table in ("messages", "notes", "projects", "tasks")])
        messages = app.rows("SELECT * FROM messages")
        self.assertTrue(any(m["recipient_id"] and m["reply_to_id"] is None for m in messages))
        self.assertTrue(any(m["reply_to_id"] for m in messages))
        self.assertEqual(len(app.rows("SELECT * FROM notes")), 7)

    def test_profile_edits_survive_initialization(self):
        body = app.ProfileInput(name="Ada", role="Analyst", description="Compare observations.",
                                personality="Precise and clear.", background="Analysis specialist.",
                                goal="Review results.", skills=["Analysis"])
        asyncio.run(app.update_profile("A01", body))
        app.init_db()
        profile = app.one("SELECT * FROM agents WHERE id='A01'")
        self.assertEqual(profile["name"], "Ada")
        self.assertEqual(profile["role"], "Analyst")
        self.assertEqual(profile["skills_json"], '["Analysis"]')

    def test_gemini_uses_profile_and_directed_context(self):
        agent = app.one("SELECT * FROM agents WHERE id='A01'")
        incoming = {"id": 42, "agent_id": "A05", "content": "Check the evidence"}
        with patch.object(app, "API_KEY", "test-key"), patch("google.genai.Client") as client:
            client.return_value.models.generate_content.return_value = SimpleNamespace(
                text='{"type":"message","recipient_id":"A05","reply_to_id":42,"content":"I can review it."}')
            action = asyncio.run(app.gemini_plan(agent, "Review findings", "Shared update", 1, incoming))
        prompt = client.return_value.models.generate_content.call_args.kwargs["contents"]
        self.assertIn(agent["personality"], prompt)
        self.assertIn("Check the evidence", prompt)
        self.assertEqual(action["reply_to_id"], 42)
        self.assertEqual(action["_source"], "agent")


if __name__ == "__main__":
    unittest.main()
