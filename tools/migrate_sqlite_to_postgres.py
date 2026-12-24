"""Copy a stopped ECHO SQLite database into an empty Postgres database."""
import argparse
import os
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from dotenv import load_dotenv
from echo_database import IDENTITY_TABLES, PostgresStore

TABLES = ("agents", "messages", "notes", "projects", "tasks", "events", "settings", "memories",
          "experiments", "experiment_steps", "experiment_tasks", "world_state")


def migrate(source_path, url):
    from psycopg import sql

    source_path = Path(source_path).resolve(strict=True)
    source = sqlite3.connect(source_path.as_uri() + "?mode=ro", uri=True)
    source.row_factory = sqlite3.Row
    store = PostgresStore(url)
    counts = {}
    try:
        source.execute("BEGIN")
        store.migrate()
        with store.connection() as target:
            for table in TABLES:
                if target.execute(sql.SQL("SELECT 1 FROM {} LIMIT 1").format(sql.Identifier(table))).fetchone():
                    raise ValueError("The destination contains ECHO records. Use an empty destination.")
            existing = {r[0] for r in source.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            for table in TABLES:
                if table not in existing:
                    continue
                rows = source.execute(f'SELECT * FROM "{table}"')
                columns = [column[0] for column in rows.description]
                destination_columns = {r[0] for r in target.execute("""SELECT column_name FROM information_schema.columns
                    WHERE table_schema=current_schema() AND table_name=%s""", (table,))}
                if set(columns) - destination_columns:
                    raise ValueError(f"The source has unsupported columns in {table}.")
                statement = sql.SQL("INSERT INTO {} ({}) VALUES ({})").format(
                    sql.Identifier(table), sql.SQL(",").join(map(sql.Identifier, columns)),
                    sql.SQL(",").join(sql.Placeholder() for _ in columns))
                count = 0
                while batch := rows.fetchmany(500):
                    values = []
                    for row in batch:
                        item = dict(row)
                        if table == "settings" and item["key"] == "running":
                            item["value"] = "false"
                        values.append(tuple(item[column] for column in columns))
                    with target.cursor() as cursor:
                        cursor.executemany(statement, values)
                    count += len(batch)
                counts[table] = count
                if table in IDENTITY_TABLES:
                    target.execute(sql.SQL("""SELECT setval(pg_get_serial_sequence(%s,'id'),
                        COALESCE(MAX(id),1), MAX(id) IS NOT NULL) FROM {}""").format(sql.Identifier(table)), (table,))
        return counts
    finally:
        source.close()
        store.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sqlite", default="echo.db", help="Existing SQLite database path")
    args = parser.parse_args()
    load_dotenv()
    url = os.getenv("ECHO_DATABASE_URL", "").strip()
    if not url:
        parser.error("Set ECHO_DATABASE_URL in the environment or .env first.")
    try:
        for table, count in migrate(args.sqlite, url).items():
            print(f"{table}: {count}")
    except Exception as exc:
        print(f"Migration failed ({type(exc).__name__}). No record copy was committed.", file=sys.stderr)
        sys.exit(1)
