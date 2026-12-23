from pathlib import Path
from src.database import database_url, make_engine, session_factory
from src.auth.router import router as auth_router
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from src.config import ROOT, settings
from src.safeguards import PublicAccessMiddleware
from src.orders.router import router as orders_router
from src.orders.jobs import router as jobs_router
from src.customers.router import router as customers_router
from src.catalogue.router import router as catalogue_router


PAGE_HEADERS = {
    "Cache-Control": "no-cache",
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    "Referrer-Policy": "same-origin",
    "X-Content-Type-Options": "nosniff",
}


class Assets(StaticFiles):
    """Vite puts a content hash in each file name, so browsers can keep them."""
    def file_response(self, *args, **kwargs):
        response = super().file_response(*args, **kwargs)
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response


def create_app(dist: Path | None = None, db_url: str | None = None) -> FastAPI:
    app = FastAPI(title=settings.app_name)
    app.state.engine = make_engine(database_url(db_url))
    app.state.sessions = session_factory(app.state.engine)

    app.add_middleware(PublicAccessMiddleware, sessions=app.state.sessions)

    @app.get("/api/health", tags=["health"])
    def health():
        return {"status": "ok"}

    for router in (auth_router, orders_router, jobs_router, customers_router, catalogue_router):
        app.include_router(router, prefix="/api")

    build = (dist or ROOT / "app" / "dist").resolve()
    if (build / "index.html").is_file():
        if (build / "assets").is_dir():
            app.mount("/assets", Assets(directory=build / "assets"), name="assets")

        @app.get("/{path:path}", include_in_schema=False)
        def frontend(path: str):
            if path == "api" or path.startswith("api/"):
                raise HTTPException(404, "API route not found")
            target = (build / path).resolve()
            if build in target.parents and target.is_file():
                return FileResponse(target, headers=PAGE_HEADERS)
            return FileResponse(build / "index.html", headers=PAGE_HEADERS)

    return app

app = create_app()
