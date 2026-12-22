from importlib.metadata import version

import veriloop


def test_package_version_matches_metadata() -> None:
    assert veriloop.__version__ == version("veriloop-core")
