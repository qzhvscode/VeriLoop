import veriloop


def test_package_importable() -> None:
    assert veriloop.__version__ == "0.1.0"
