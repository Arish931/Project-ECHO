import asyncio
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
import app
import echo_budget
import echo_tasks


class TaskTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.old_db = app.DB_PATH
        app.DB_PATH = str(Path(self.temp.name) / "tasks.db")
        self.key = patch.object(app, "API_KEY", "")
        self.key.start()
        app.init_db()

    def tearDown(self):
        self.key.stop()
        app.DB_PATH = self.old_db
        self.temp.cleanup()

    def task(self, title, deps=(), assignee="A01"):
        return app.create_task("A02", title, "Review the research evidence", list(deps), assignee)

    def schedule(self):
        with app.db() as c:
            echo_tasks.schedule(c, app.rows("SELECT * FROM agents ORDER BY id"), app.now())

    def status(self, tid):
        return app.one("SELECT status FROM tasks WHERE id=?", (tid,))["status"]

    def action(self, aid, kind, tid, report=""):
        agent = app.one("SELECT * FROM agents WHERE id=?", (aid,))
        return app.apply_action(agent, {"type": kind, "task_id": tid, "report": report})

    def test_dependencies_claim_ownership_and_completion(self):
        first = self.task("Review evidence")
        second = self.task("Summarize findings", [first], "A05")
        self.schedule()
        self.assertEqual(self.status(first), "ready")
        self.assertEqual(self.status(second), "proposed")
        self.assertIn("rejected", self.action("A02", "claim_task", first).lower())
        self.action("A01", "claim_task", first)
        self.assertEqual(self.status(first), "in_progress")
        self.action("A01", "complete_task", first)
        self.assertEqual(self.status(first), "in_progress")
        self.action("A01", "complete_task", first, "Simulated evidence review completed.")
        self.schedule()
        self.assertEqual(self.status(first), "completed")
        self.assertEqual(self.status(second), "ready")
        self.assertTrue(app.one("SELECT completion_report FROM tasks WHERE id=?", (first,))["completion_report"])
        self.assertTrue(app.one("SELECT id FROM memories WHERE source='task_report'"))

    def test_duplicates_invalid_dependencies_and_cancelled_dependency(self):
        first = self.task("Review evidence!")
        with self.assertRaises(ValueError): self.task("review EVIDENCE")
        with self.assertRaises(ValueError): self.task("Other task", [9999])
        with self.assertRaises(ValueError): self.task("Other task", assignee="A99")
        second = self.task("Dependent task", [first])
        asyncio.run(app.control_task(first, app.TaskControl(action="cancel")))
        self.schedule()
        self.assertEqual(self.status(second), "cancelled")

    def test_task_turn_limit_and_retry(self):
        tid = self.task("Investigate observations")
        self.schedule()
        with app.db() as c:
            for _ in range(echo_tasks.MAX_TASK_TURNS): echo_tasks.count_turn(c, tid, app.now())
        self.assertEqual(self.status(tid), "failed")
        asyncio.run(app.control_task(tid, app.TaskControl(action="retry")))
        self.schedule()
        self.assertEqual(self.status(tid), "ready")

    def test_demo_runs_tasks_and_respects_action_limit(self):
        tid = self.task("Review evidence")
        budget = app.budget_state()
        budget["limits"]["max_actions_per_cycle"] = 1
        app.save_budget(budget)
        with patch.object(app.asyncio, "sleep", new_callable=AsyncMock):
            for _ in range(30): asyncio.run(app.run_cycle(force=True))
        self.assertEqual(self.status(tid), "completed")
        self.assertEqual(app.budget_state()["usage"]["actions"], app.budget_state()["usage"]["cycles"])
        self.assertGreater(app.one("SELECT turns FROM tasks WHERE id=?", (tid,))["turns"], 0)

    def test_budget_stops_and_requires_reset(self):
        budget = app.budget_state()
        budget["limits"]["max_actions"] = 1
        app.save_budget(budget)
        with patch.object(app.asyncio, "sleep", new_callable=AsyncMock):
            reason = asyncio.run(app.run_cycle(force=True))
        self.assertIn("actions", reason)
        self.assertEqual(app.budget_state()["usage"]["actions"], 1)
        with self.assertRaises(HTTPException): asyncio.run(app.start())
        asyncio.run(app.reset_budget())
        self.assertEqual(app.budget_state()["usage"]["actions"], 0)

    def test_live_reservation_and_measured_usage(self):
        budget = app.budget_state()
        budget["limits"].update(max_tokens=1, input_usd_per_million=1, output_usd_per_million=2)
        app.save_budget(budget)
        with patch.object(app, "API_KEY", "test-key"), patch("google.genai.Client") as client:
            reason = asyncio.run(app.run_cycle(force=True))
            self.assertIn("Token", reason)
            client.assert_not_called()
            asyncio.run(app.reset_budget())
            budget["limits"]["max_tokens"] = 200000
            budget["usage"] = echo_budget.empty_usage()
            budget["limits"]["max_actions_per_cycle"] = 1
            app.save_budget(budget)
            client.return_value.models.generate_content.return_value = SimpleNamespace(
                text='{"type":"idle"}', usage_metadata=SimpleNamespace(prompt_token_count=12, total_token_count=20))
            asyncio.run(app.run_cycle(force=True))
        usage = app.budget_state()["usage"]
        self.assertEqual((usage["input_tokens"], usage["output_tokens"]), (12, 8))
        self.assertAlmostEqual(usage["cost_usd"], 0.000028)

    def test_cost_limits_and_paused_configuration(self):
        limits = app.budget_state()["limits"]
        limits.update(max_cost_usd=0.01, input_usd_per_million=1, output_usd_per_million=2)
        self.assertIn("Cost", echo_budget.reserve(limits, echo_budget.empty_usage(), 10000, 1000, True))
        asyncio.run(app.start())
        with self.assertRaises(HTTPException): asyncio.run(app.reset_budget())
        asyncio.run(app.pause())
        result = asyncio.run(app.update_budget(app.BudgetLimits(**limits)))
        self.assertEqual(result["limits"]["max_cost_usd"], 0.01)


if __name__ == "__main__":
    unittest.main()
