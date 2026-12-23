from fastapi.testclient import TestClient
from src.main import create_app


def test_health_and_unknown_order(guest):
    with guest as client:
        assert client.get("/api/health").json() == {"status": "ok"}
        assert client.get("/api/orders").json()["items"] == []
        assert client.get("/api/orders/unknown").status_code == 404


def test_frontend_deep_links_preserve_api_404(tmp_path, app):
    (tmp_path / "index.html").write_text("<main>app shell</main>")
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "app-hash.js").write_text("")
    with TestClient(create_app(tmp_path, db_url=app.state.engine.url.render_as_string(hide_password=False))) as client:
        page = client.get("/orders/example/review")
        assert "app shell" in page.text
        assert "frame-ancestors 'none'" in page.headers["content-security-policy"]
        assert page.headers["cache-control"] == "no-cache"
        assert "immutable" in client.get("/assets/app-hash.js").headers["cache-control"]
        assert client.get("/api/missing").status_code == 404
