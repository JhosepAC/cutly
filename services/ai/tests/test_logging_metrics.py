from __future__ import annotations

import io
import json
import logging
from typing import Any

from app.logging_config import JsonFormatter, configure_logging, log_event
from app.metrics import Metrics, process_rss_bytes


def test_json_formatter_sanitizes_sensitive_fields() -> None:
    record = logging.LogRecord(
        name="cutly_ai.test",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="inference_completed",
        args=(),
        exc_info=None,
    )
    record.fields = {
        "image": b"raw-bytes",
        "imageBytes": 12345,
        "service_token": "secret-token",
        "filename": "photo.jpg",
        "clientIp": "203.0.113.5",
        "requestId": "req_123",
        "status": 200,
        "durationMs": 12.5,
        "refined": True,
        "extra": {"nested": 1},
    }
    payload = json.loads(JsonFormatter().format(record))
    assert payload["event"] == "inference_completed"
    assert payload["requestId"] == "req_123"
    assert payload["status"] == 200
    assert payload["durationMs"] == 12.5
    assert payload["refined"] is True
    for forbidden in ("image", "imageBytes", "service_token", "filename", "clientIp"):
        assert forbidden not in payload
    assert "secret-token" not in json.dumps(payload)
    assert "203.0.113.5" not in json.dumps(payload)
    assert payload["extra"] == {"nested": 1}


def test_sanitizer_drops_nested_sensitive_keys_and_scrubs_pii() -> None:
    record = logging.LogRecord(
        name="cutly_ai.test",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="abuse",
        args=(),
        exc_info=None,
    )
    record.fields = {
        "request_id": "req_abc",
        "inputWidth": 120,
        "nested": {
            "serviceToken": "secret-token",
            "remote_ip": "203.0.113.6",
            "safe": "ok",
        },
        "listSafe": [{"cookie": "sid=1"}, {"keep": 2}],
        "contactText": "contacto persona@example.com",
        "address": "desde 198.51.100.7",
        "auth": "Bearer abc.def.ghi",
        "inline": "data:image/png;base64,AAAA",
        "binary": b"raw-image-bytes",
        "huge": "x" * 500,
    }
    payload = json.loads(JsonFormatter().format(record))

    assert payload["request_id"] == "req_abc"
    assert payload["inputWidth"] == 120
    assert payload["nested"] == {"safe": "ok"}
    assert payload["listSafe"] == [{}, {"keep": 2}]
    assert payload["contactText"] == "contacto [redacted-email]"
    assert payload["address"] == "desde [redacted-ip]"
    assert payload["auth"] == "Bearer [redacted]"
    assert payload["inline"] == "[redacted-image]"
    assert payload["binary"] == "[binary]"
    assert len(payload["huge"]) == 200
    serialized = json.dumps(payload)
    assert "secret-token" not in serialized
    assert "persona@example.com" not in serialized
    assert "198.51.100.7" not in serialized
    assert "raw-image-bytes" not in serialized


def test_log_event_sanitizes_and_serializes() -> None:
    logger = logging.getLogger("cutly_ai.test_event")
    logger.setLevel(logging.INFO)
    logger.propagate = False
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(JsonFormatter())
    logger.addHandler(handler)
    try:
        log_event(
            logger,
            "inference_request",
            image=b"secret-bytes",
            token="very-secret",
            request_id="req_abc",
            status=200,
            huge="x" * 500,
        )
    finally:
        logger.removeHandler(handler)

    payload: dict[str, Any] = json.loads(stream.getvalue())
    assert payload["event"] == "inference_request"
    assert payload["request_id"] == "req_abc"
    assert len(payload["huge"]) == 200
    assert "secret" not in json.dumps(payload)


def test_configure_logging_is_idempotent() -> None:
    root = logging.getLogger("cutly_ai")
    original_handlers = list(root.handlers)
    original_level = root.level
    root.handlers.clear()
    try:
        configure_logging("DEBUG")
        configure_logging("WARNING")
        assert len(root.handlers) == 1
        assert root.level == logging.WARNING
    finally:
        root.handlers.clear()
        root.handlers.extend(original_handlers)
        root.setLevel(original_level)


def test_metrics_render_counts_histograms_and_restarts() -> None:
    metrics = Metrics()
    metrics.record_request(200, "OK", 0.3)
    metrics.record_request(200, "OK", 4.0)
    metrics.record_request(422, "INVALID_OUTPUT", 0.01)
    metrics.record_inference(0.2)
    metrics.record_restart("timeout")
    metrics.record_restart("timeout")
    metrics.record_restart("recycle")
    metrics.record_queue_wait(0.05)
    metrics.record_queue_wait(1.2)
    metrics.record_queue_rejection("full")
    metrics.record_queue_rejection("timeout")
    metrics.record_queue_rejection("full")

    text = metrics.render(runner=None, process_rss_bytes=1234)

    assert 'cutly_ai_requests_total{status="200",code="OK",outcome="success"} 2' in text
    assert 'cutly_ai_requests_total{status="422",code="INVALID_OUTPUT",outcome="error"} 1' in text
    assert 'cutly_ai_request_duration_seconds_bucket{le="0.5"} 2' in text
    assert 'cutly_ai_request_duration_seconds_bucket{le="+Inf"} 3' in text
    assert "cutly_ai_request_duration_seconds_count 3" in text
    assert "cutly_ai_inference_duration_seconds_count 1" in text
    assert 'cutly_ai_worker_restarts_total{reason="timeout"} 2' in text
    assert 'cutly_ai_worker_restarts_total{reason="recycle"} 1' in text
    assert "cutly_ai_queue_wait_seconds_count 2" in text
    assert 'cutly_ai_queue_wait_seconds_bucket{le="0.1"} 1' in text
    assert 'cutly_ai_queue_rejections_total{reason="full"} 2' in text
    assert 'cutly_ai_queue_rejections_total{reason="timeout"} 1' in text
    assert "cutly_ai_capacity 0" in text
    assert "cutly_ai_queue_waiting 0" in text
    assert "cutly_ai_model_ready 0" in text
    assert "cutly_ai_process_rss_bytes 1234" in text


def test_process_rss_bytes_is_positive() -> None:
    assert process_rss_bytes() > 0
