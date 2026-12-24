import asyncio
import csv
import io
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import HTTPException
import app
import echo_experiments as lab


class ExperimentTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.old_db = app.DB_PATH
        app.DB_PATH = str(Path(self.temp.name) / "lab.db")
        self.key = patch.object(app, "API_KEY", "")
        self.key.start()
        app.init_db()

    def tearDown(self):
        self.key.stop()
        app.DB_PATH = self.old_db
        self.temp.cleanup()

    def create(self, mode="collaborative", rounds=3, **kwargs):
        body = app.ExperimentInput(name="Orchard study", hypothesis="Collaboration may improve planning.",
                                   objective="Plan an orchard study", mode=mode, rounds=rounds, **kwargs)
        return asyncio.run(app.create_experiment(body))["id"]

    def execute(self, rid):
        async def go():
            await app.start_experiment(rid)
            await app.experiment_task
        asyncio.run(go())
        return app.get_experiment(rid)

    def test_run_report_exports_and_repeat(self):
        rid = self.create()
        data = self.execute(rid)
        self.assertEqual(data["run"]["status"], "completed")
        self.assertTrue(data["run"]["started_at"] and data["run"]["ended_at"])
        self.assertEqual(data["metrics"]["turns"], 30)
        self.assertGreater(data["metrics"]["messages"], 0)
        self.assertGreater(data["metrics"]["completed_tasks"], 0)
        self.assertEqual(data["metrics"]["input_tokens"], 0)
        self.assertEqual(len(json.loads(app.export_experiment(rid, "json").body)["steps"]), 30)
        rows = list(csv.DictReader(io.StringIO(lab.csv_report(data))))
        self.assertEqual(rows[0]["record_type"], "summary")
        self.assertTrue(any(r["record_type"] == "task" for r in rows))
        clone = asyncio.run(app.clone_experiment(rid))["id"]
        comparison = app.compare_experiments([rid, clone])["runs"]
        self.assertEqual(comparison[0]["run"]["config"], comparison[1]["run"]["config"])
        self.assertEqual(comparison[1]["run"]["status"], "draft")
        self.assertEqual(len(app.rows("SELECT * FROM messages")), 0)
        self.assertEqual(len(app.rows("SELECT * FROM tasks")), 0)

    def test_context_isolation_and_single_agent(self):
        rid = self.create("independent", 1)
        with app.db() as c:
            lab.step(c, rid, 1, "A01", {"type":"message", "content":"Private orchard finding"}, "Recorded", 1, 0, 0, "none", "local-demo", app.now())
            run = lab.get(c, rid)
            self.assertNotIn("Private orchard", lab.context_for(c, run, "A02"))
            run["config"]["mode"] = "collaborative"
            self.assertIn("Private orchard", lab.context_for(c, run, "A02"))
        single = self.execute(self.create("single", 2))
        self.assertEqual(single["metrics"]["turns"], 2)
        self.assertEqual({s["agent_id"] for s in single["steps"]}, {"A01"})

    def test_budget_stops_before_model_call(self):
        with patch.object(app, "API_KEY", "test-key"):
            rid = self.create("single", 1, max_tokens=1)
            with patch("google.genai.Client") as client:
                data = self.execute(rid)
                client.assert_not_called()
        self.assertEqual(data["run"]["status"], "limited")
        self.assertIn("Token", data["run"]["reason"])
        self.assertEqual(data["metrics"]["turns"], 0)

    def test_model_configuration_usage_and_fallback(self):
        with patch.object(app, "API_KEY", "test-key"), patch("google.genai.Client") as client:
            client.return_value.models.generate_content.return_value = SimpleNamespace(
                text='{"type":"message","content":"A finding"}',
                usage_metadata=SimpleNamespace(prompt_token_count=20, total_token_count=28))
            data = self.execute(self.create("single", 1, seed=7, temperature=0.3))
            call = client.return_value.models.generate_content.call_args.kwargs
        self.assertEqual(call["config"]["seed"], 8)
        self.assertEqual(call["config"]["temperature"], 0.3)
        self.assertEqual(data["metrics"]["input_tokens"], 20)
        self.assertEqual(data["metrics"]["output_tokens"], 8)
        self.assertEqual(data["steps"][0]["usage_source"], "measured")
        with patch.object(app, "API_KEY", "test-key"), patch("google.genai.Client") as client:
            client.return_value.models.generate_content.side_effect = RuntimeError("unavailable")
            fallback = self.execute(self.create("single", 1))
        self.assertEqual(fallback["metrics"]["fallback_turns"], 1)
        self.assertEqual(fallback["metrics"]["estimated_usage_turns"], 1)

    def test_world_exclusion_and_interruption(self):
        rid = self.create("single", 1)
        asyncio.run(app.start())
        with self.assertRaises(HTTPException): asyncio.run(app.start_experiment(rid))
        asyncio.run(app.pause())
        with app.db() as c:
            lab.status(c, rid, "running", app.now())
            lab.interrupt(c, app.now())
        self.assertEqual(app.get_experiment(rid)["run"]["status"], "interrupted")
        with self.assertRaises(HTTPException): asyncio.run(app.start_experiment(rid))


if __name__ == "__main__":
    unittest.main()
