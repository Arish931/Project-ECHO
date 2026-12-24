import tempfile
import unittest
from pathlib import Path

from fastapi import HTTPException
import app
from echo_world import World


class DashboardTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.old_db, self.old_world = app.DB_PATH, app.world
        app.DB_PATH = str(Path(self.temp.name) / "dashboard.db")
        app.init_db()
        app.world = World(app.db, app.log_event, app.add_message)

    def tearDown(self):
        app.DB_PATH, app.world = self.old_db, self.old_world
        self.temp.cleanup()

    def test_timeline_filters_paginates_and_treats_text_as_data(self):
        app.log_event("A01", "Researcher", "note", "Orchard observations")
        app.log_event("A02", "Strategist", "task", "Orchard plan")
        app.log_event("A01", "Researcher", "note", "<b>Orchard results</b>")
        page = app.world_timeline("A01", "note", "orchard", None, 1)
        self.assertTrue(page["has_more"])
        self.assertEqual(page["items"][0]["detail"], "<b>Orchard results</b>")
        older = app.world_timeline("A01", "note", "orchard", page["items"][0]["id"], 1)
        self.assertEqual(older["items"][0]["detail"], "Orchard observations")
        self.assertFalse(older["has_more"])
        self.assertEqual(page["event_types"], ["note", "task"])
        with self.assertRaises(HTTPException): app.world_timeline("A99", None, "", None, 40)

    def test_snapshot_matches_live_initial_state(self):
        snapshot = app.get_world_snapshot()
        self.assertEqual(snapshot["type"], "snapshot")
        self.assertEqual(len(snapshot["profiles"]), 10)
        self.assertEqual(len(snapshot["world"]["agents"]), 10)
        self.assertIn("budget", snapshot)
        self.assertIn("task_revision", snapshot)


if __name__ == "__main__":
    unittest.main()
