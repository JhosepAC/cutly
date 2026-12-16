from fastapi.testclient import TestClient

from app.main import create_app
from tests.fakes import OkProvider
from tests.helpers import make_settings


def test_health_returns_ok() -> None:
    app = create_app(make_settings(), provider=OkProvider())
    with TestClient(app) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "cutly-ai"}


def test_ready_reports_model_ready() -> None:
    app = create_app(make_settings(), provider=OkProvider())
    with TestClient(app) as client:
        response = client.get("/ready")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["checks"] == {"api": "ok", "model": "ok"}
    assert body["model"] == "isnet-general-use"
    assert body["capacity"] == {"slots": 1, "inFlight": 0}


def test_root_is_not_documented() -> None:
    app = create_app(make_settings(), provider=OkProvider())
    with TestClient(app) as client:
        response = client.get("/")

    assert response.status_code == 200
    assert response.json()["service"] == "cutly-ai"
