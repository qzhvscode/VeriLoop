"""FastAPI 应用入口。"""

from fastapi import FastAPI

import veriloop

app = FastAPI(title="VeriLoop API", version=veriloop.__version__)


@app.get("/health")
def health() -> dict[str, str]:
    """存活检查。"""
    return {"status": "ok", "version": veriloop.__version__}
