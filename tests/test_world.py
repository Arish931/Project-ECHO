import asyncio
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import app
from echo_world import World, SITES, center


class WorldTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.previous_db = app.DB_PATH
        app.DB_PATH = str(Path(self.temp.name) / "test.db")
        app.init_db()
        self.world = World(app.db, app.log_event, app.add_message)

    def tearDown(self):
        app.DB_PATH = self.previous_db
        self.temp.cleanup()

    def test_all_sites_are_reachable(self):
        start = SITES["library"]["spot"]
        for site in SITES.values():
            with self.subTest(site=site["id"]):
                path = self.world.nav.path(start, site["spot"])
                self.assertTrue(path or self.world.nav.nearest(start) == self.world.nav.nearest(site["spot"]))
                for point in path:
                    self.assertIn((int(point[0]//8), int(point[1]//8)), self.world.nav.open)

    def test_movement_and_persistence(self):
        self.assertEqual(len(self.world.public()["agents"]), 10)
        self.world.speed = 10
        for _ in range(30):
            self.world.tick(.25)
        self.world.save()
        restored = World(app.db, app.log_event, app.add_message)
        self.assertEqual(restored.speed, 10)
        self.assertAlmostEqual(restored.elapsed, self.world.elapsed)
        self.assertEqual(restored.agents["A01"]["x"], self.world.agents["A01"]["x"])
        self.assertTrue(any(a["path"] for a in self.world.agents.values()))

    def test_world_conversations_are_recorded(self):
        a, b = self.world.agents["A01"], self.world.agents["A02"]
        b.update(x=a["x"], y=a["y"], path=[])
        self.world.tick(.25)
        messages = app.rows("SELECT * FROM messages ORDER BY id")
        self.assertGreaterEqual(len(messages), 2)
        self.assertEqual(messages[0]["recipient_id"], "A02")
        self.assertEqual(messages[0]["source"], "world")

    def test_history_and_message_search(self):
        app.add_message("A01", "Researcher", "Review the evidence", "A02", "world")
        self.assertEqual(len(app.world_messages("evidence", "A02", None, 80)), 1)
        history = app.agent_history("A02", 0, 50)
        self.assertEqual(history[0]["kind"], "message")

    def test_demo_does_not_request_a_model(self):
        agent = app.one("SELECT * FROM agents WHERE id='A01'")
        with patch.object(app, "API_KEY", ""):
            action = asyncio.run(app.gemini_plan(agent, "Review findings", ""))
        self.assertEqual(action["type"], "create_note")
        self.assertEqual(action["_source"], "demo")
        self.assertEqual(app.rows("SELECT * FROM events WHERE event_type='model_fallback'"), [])

    def test_demo_replies_to_a_direct_message_once(self):
        app.add_message("HUMAN", "You", "Please review the evidence", "A01", "human")
        agent = app.one("SELECT * FROM agents WHERE id='A01'")
        key, progress, incoming = app.turn_state("A01", "Review findings")
        reply = app.demo_plan(agent, "Review findings", "", incoming=incoming)
        app.apply_action(agent, reply)
        self.assertEqual(reply["recipient_id"], "HUMAN")
        self.assertEqual(reply["reply_to_id"], incoming["id"])
        self.assertIn("Please review the evidence", reply["content"])
        progress["seen"] = incoming["id"]
        import json
        app.set_setting(key, json.dumps(progress))
        self.assertIsNone(app.turn_state("A01", "Review findings")[2])


if __name__ == "__main__":
    unittest.main()
