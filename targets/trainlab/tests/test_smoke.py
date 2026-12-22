from importlib.metadata import version

import trainlab


def test_package_version_matches_metadata() -> None:
    assert trainlab.__version__ == version("trainlab")
