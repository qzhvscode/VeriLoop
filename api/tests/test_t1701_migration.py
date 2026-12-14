"""T17.1 迁移：在 t1604 库上新增 custom_method 表，既有数据不变，可回退。"""

from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect, text

from veriloop_api.db.session import make_engine


def test_custom_method_migration_adds_table_and_downgrades(tmp_path):
    engine = make_engine(f"sqlite:///{tmp_path / 'previous.db'}")
    config = Config()
    config.set_main_option(
        "script_location", str(Path(__file__).parents[1] / "src/veriloop_api/db/migrations")
    )
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "t1604_scripts")
        connection.execute(text("INSERT INTO constraint_model (id, document) VALUES ('m', '{}')"))
        assert "custom_method" not in inspect(connection).get_table_names()
        command.upgrade(config, "head")
        assert connection.scalar(text("SELECT version_num FROM alembic_version")) == (
            "t1701_custom_methods"
        )
        assert "custom_method" in inspect(connection).get_table_names()
        connection.execute(
            text(
                "INSERT INTO custom_method (model_id, key, definition, admission, created_by, "
                "created_at) VALUES ('m', 'robust', '{}', '{}', 'x', '2026')"
            )
        )
        assert connection.scalar(text("SELECT count(*) FROM constraint_model")) == 1
        command.downgrade(config, "t1604_scripts")
        assert "custom_method" not in inspect(connection).get_table_names()
