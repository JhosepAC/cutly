from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_returns_ok() -> None:
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "cutly-ai"}


def test_ready_reports_pending_model() -> None:
    response = client.get("/ready")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["checks"]["model"] == "pending"


def test_root_is_not_documented() -> None:
    response = client.get("/")

    assert response.status_code == 200
    assert response.json()["service"] == "cutly-ai"
