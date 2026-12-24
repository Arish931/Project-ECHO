"""Optional integration test. Install pgserver and set ECHO_TEST_POSTGRES=1."""
import asyncio
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import app
import echo_tasks
from echo_database import PostgresStore
from tools.migrate_sqlite_to_postgres import migrate


@unittest.skipUnless(os.getenv("ECHO_TEST_POSTGRES") == "1", "Postgres integration test is opt-in")
class PostgresTests(unittest.TestCase):
    def test_copy_and_run_on_postgres(self):
        import pgserver

        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            server = pgserver.get_server(root / "pg", cleanup_mode="delete")
            previous_path, previous_store = app.DB_PATH, app.postgres_store
            store = None
            try:
                app.DB_PATH = str(root / "source.db")
                with patch.object(app, "API_KEY", ""):
                    app.init_db()
                    app.add_message("A01", "Researcher", "A saved observation", "A02")
                    app.set_setting("running", "true")
                    counts = migrate(app.DB_PATH, server.get_uri())
                    self.assertEqual(counts["agents"], 10)
                    with self.assertRaises(ValueError):
                        migrate(app.DB_PATH, server.get_uri())
                    store = PostgresStore(server.get_uri())
                    store.migrate()
                    app.postgres_store = store
                    app.init_db()
                    self.assertEqual(app.setting("running"), "false")
                    self.assertEqual(app.rows("SELECT * FROM messages")[0]["content"], "A saved observation")
                    app.add_message("A02", "Strategist", "A new observation", "A01")
                    message_id = app.one("SELECT MAX(id) AS id FROM messages")["id"]
                    self.assertGreater(message_id, 1)
                    with app.db() as conn:
                        tid = echo_tasks.create(conn, "A01", "Review observations", "Compare the notes", [], "A02", app.now(), {"A01", "A02"})
                    self.assertTrue(tid)
                    self.assertTrue(app.world_revision())
                    self.assertEqual(len(app.world_messages("observation", None, None, 80)), 2)
                    asyncio.run(app.run_cycle(force=True))
                    self.assertTrue(app.rows("SELECT * FROM memories"))
                    world = app.World(app.db, app.log_event, app.add_message)
                    world.save()
                    self.assertTrue(app.one("SELECT * FROM world_state WHERE id=1"))
                    body = app.ExperimentInput(name="Trial", hypothesis="Compare results", objective="Review observations", mode="single", rounds=1)
                    rid = asyncio.run(app.create_experiment(body))["id"]
                    async def run():
                        await app.start_experiment(rid)
                        await app.experiment_task
                    asyncio.run(run())
                    self.assertEqual(app.get_experiment(rid)["run"]["status"], "completed")
            finally:
                app.DB_PATH, app.postgres_store = previous_path, previous_store
                if store:
                    store.close()
                server.cleanup()
