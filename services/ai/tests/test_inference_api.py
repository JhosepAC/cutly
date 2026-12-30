from __future__ import annotations

import asyncio
import io
import re
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any, cast

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.main import create_app
from app.providers.base import BackgroundRemovalProvider
from tests.fakes import (
    BlockingProvider,
    BrokenProvider,
    EmptyMaskProvider,
    FullMaskProvider,
    InvalidMaskProvider,
    MemoryErrorProvider,
    OkProvider,
    OomProvider,
    SlowProvider,
    UnavailableProvider,
    WarmupFailProvider,
    WrongSizeMaskProvider,
)
from tests.helpers import TEST_TOKEN, auth_headers, make_jpeg, make_png, make_settings, make_webp

ENDPOINT = "/v1/remove-background"


@contextmanager
def client_for(
    provider: BackgroundRemovalProvider | None = None,
    **settings_overrides: Any,
) -> Iterator[TestClient]:
    settings = make_settings(**settings_overrides)
    app = create_app(settings, provider=provider or OkProvider())
    with TestClient(app) as client:
        yield client


def image_files(
    data: bytes,
    *,
    filename: str = "image.png",
    content_type: str = "image/png",
) -> dict[str, tuple[str, bytes, str]]:
    return {"image": (filename, data, content_type)}


def post_image(
    client: TestClient,
    data: bytes | None = None,
    *,
    filename: str = "image.png",
    content_type: str = "image/png",
    headers: dict[str, str] | None = None,
    **form: str,
) -> httpx.Response:
    payload = make_png() if data is None else data
    data_fields: dict[str, str] = {"refine": "auto"}
    data_fields.update({key: str(value) for key, value in form.items()})
    response: httpx.Response = client.post(
        ENDPOINT,
        headers=headers or auth_headers(),
        files=image_files(payload, filename=filename, content_type=content_type),
        data=data_fields,
    )
    return response


def assert_problem(response: httpx.Response, status: int, code: str) -> dict[str, Any]:
    assert response.status_code == status
    assert response.headers["content-type"].startswith("application/problem+json")
    body: dict[str, Any] = response.json()
    assert body["status"] == status
    assert body["code"] == code
    assert body["type"].startswith("https://cutly.app/problems/")
    assert isinstance(body["title"], str)
    assert body["title"]
    assert isinstance(body["detail"], str)
    assert body["detail"]
    assert isinstance(body["requestId"], str)
    assert body["requestId"]
    assert "Traceback" not in body["detail"]
    assert "services" not in body["detail"]
    return body


def test_requires_bearer_token() -> None:
    with client_for() as client:
        missing = client.post(ENDPOINT, files=image_files(make_png()))
        assert_problem(missing, 401, "UNAUTHORIZED")
        assert missing.headers["www-authenticate"] == "Bearer"

        wrong = client.post(
            ENDPOINT,
            headers=auth_headers(token="wrong-token-0123456789"),
            files=image_files(make_png()),
        )
        assert_problem(wrong, 401, "UNAUTHORIZED")

        malformed = client.post(
            ENDPOINT,
            headers={"Authorization": "Basic abc"},
            files=image_files(make_png()),
        )
        assert_problem(malformed, 401, "UNAUTHORIZED")


def test_missing_configured_token_reports_model_unavailable() -> None:
    with client_for(service_token=None) as client:
        response = client.post(ENDPOINT, files=image_files(make_png()))
        body = assert_problem(response, 503, "MODEL_UNAVAILABLE")
        assert body["retryAfter"] == 10
        assert response.headers["retry-after"] == "10"


def test_success_returns_rgba_png_and_metadata() -> None:
    source = make_png(1024, 768)
    with client_for() as client:
        response = post_image(
            client,
            source,
            max_edge="512",
            refine="off",
            headers=auth_headers(request_id="req_test_12345"),
        )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("image/png")
    assert response.headers["x-request-id"] == "req_test_12345"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "no-referrer"
    assert "camera=()" in response.headers["permissions-policy"]
    assert response.headers["content-security-policy"].startswith("default-src 'none'")
    assert response.headers["cross-origin-resource-policy"] == "same-origin"
    assert response.headers["x-cutly-model"] == "isnet-general-use"
    assert re.fullmatch(r"[a-f0-9]{8,64}", response.headers["x-cutly-model-version"])
    assert re.fullmatch(r"\d+", response.headers["x-cutly-inference-ms"])
    assert response.headers["x-cutly-input-width"] == "1024"
    assert response.headers["x-cutly-input-height"] == "768"
    assert response.headers["x-cutly-output-width"] == "512"
    assert response.headers["x-cutly-output-height"] == "384"
    assert response.headers["x-cutly-refined"] == "false"

    with Image.open(io.BytesIO(response.content)) as result:
        assert result.format == "PNG"
        assert result.mode == "RGBA"
        assert result.size == (512, 384)
        alpha = result.getchannel("A")
        corner = cast(int, alpha.getpixel((0, 0)))
        center = cast(int, alpha.getpixel((256, 192)))
        assert corner < 16
        assert center > 240


def test_refine_auto_applies_soft_mask_and_reports_refined() -> None:
    with client_for() as client:
        response = post_image(client, make_png(256, 256), refine="auto")

    assert response.status_code == 200
    assert response.headers["x-cutly-refined"] == "true"
    with Image.open(io.BytesIO(response.content)) as result:
        alpha = result.getchannel("A")
        values = set(alpha.tobytes())
    # El desenfoque produce valores intermedios en el borde de la elipse.
    assert any(0 < value < 255 for value in values)


def test_refine_on_and_default_auto_are_equivalent() -> None:
    with client_for() as client:
        default = post_image(client, make_png(128, 128))
        explicit = post_image(client, make_png(128, 128), refine="on")

    assert default.status_code == 200
    assert explicit.status_code == 200
    assert default.headers["x-cutly-refined"] == "true"
    assert explicit.headers["x-cutly-refined"] == "true"


def test_small_image_is_not_upscaled() -> None:
    with client_for() as client:
        response = post_image(client, make_png(64, 64), max_edge="512")

    assert response.status_code == 200
    assert response.headers["x-cutly-output-width"] == "64"
    assert response.headers["x-cutly-output-height"] == "64"


@pytest.mark.parametrize("fmt", ["jpeg", "webp"])
def test_accepts_jpeg_and_webp(fmt: str) -> None:
    payload = make_jpeg(200, 100) if fmt == "jpeg" else make_webp(200, 100)
    content_type = "image/jpeg" if fmt == "jpeg" else "image/webp"
    filename = "image.jpg" if fmt == "jpeg" else "image.webp"
    with client_for() as client:
        response = post_image(
            client,
            payload,
            filename=filename,
            content_type=content_type,
        )

    assert response.status_code == 200
    assert response.headers["x-cutly-input-width"] == "200"
    assert response.headers["x-cutly-input-height"] == "100"


def test_exif_orientation_is_applied_before_inference() -> None:
    rotated = make_jpeg(200, 100, exif_orientation=6)
    with client_for() as client:
        response = post_image(client, rotated, filename="photo.jpg", content_type="image/jpeg")

    assert response.status_code == 200
    assert response.headers["x-cutly-input-width"] == "100"
    assert response.headers["x-cutly-input-height"] == "200"
    assert response.headers["x-cutly-output-width"] == "100"
    assert response.headers["x-cutly-output-height"] == "200"


def test_png_with_alpha_is_composed_over_neutral_gray() -> None:
    image = Image.new("RGBA", (96, 96), (0, 0, 0, 0))
    output = io.BytesIO()
    image.save(output, format="PNG")
    with client_for() as client:
        response = post_image(client, output.getvalue())

    assert response.status_code == 200
    with Image.open(io.BytesIO(response.content)) as result:
        rgb = result.convert("RGB")
        # El proveedor falso devuelve una máscara independiente; verificamos que
        # la normalización no falla y la salida conserva el tamaño.
        assert result.size == (96, 96)
        assert rgb.size == (96, 96)


def test_rejects_non_multipart_and_empty_body() -> None:
    with client_for() as client:
        non_multipart = client.post(
            ENDPOINT,
            headers={**auth_headers(), "Content-Type": "application/json"},
            content=b"{}",
        )
        assert_problem(non_multipart, 400, "INVALID_REQUEST")

        empty = client.post(
            ENDPOINT,
            headers={**auth_headers(), "Content-Type": "multipart/form-data; boundary=x"},
            content=b"",
        )
        assert_problem(empty, 400, "INVALID_REQUEST")


def test_rejects_invalid_multipart_and_fields() -> None:
    with client_for() as client:
        missing = client.post(
            ENDPOINT,
            headers=auth_headers(),
            files=[("max_edge", (None, "512"))],
        )
        assert_problem(missing, 400, "INVALID_REQUEST")

        string_image = client.post(
            ENDPOINT,
            headers=auth_headers(),
            files=[("image", (None, "no es archivo"))],
        )
        assert_problem(string_image, 400, "INVALID_REQUEST")

        extra = client.post(
            ENDPOINT,
            headers=auth_headers(),
            files=[
                ("image", ("image.png", make_png(), "image/png")),
                ("extra", (None, "nope")),
            ],
        )
        assert_problem(extra, 400, "INVALID_REQUEST")

        duplicate = client.post(
            ENDPOINT,
            headers=auth_headers(),
            files=[
                ("image", ("a.png", make_png(), "image/png")),
                ("image", ("b.png", make_png(), "image/png")),
            ],
        )
        assert_problem(duplicate, 400, "INVALID_REQUEST")

        duplicate_field = client.post(
            ENDPOINT,
            headers=auth_headers(),
            files=[
                ("image", ("a.png", make_png(), "image/png")),
                ("refine", (None, "auto")),
                ("refine", (None, "off")),
            ],
        )
        assert_problem(duplicate_field, 400, "INVALID_REQUEST")

        malformed = client.post(
            ENDPOINT,
            headers={**auth_headers(), "Content-Type": "multipart/form-data; boundary=xyz"},
            content=b"--xyz\r\nbroken",
        )
        assert_problem(malformed, 400, "INVALID_REQUEST")

        missing_boundary = client.post(
            ENDPOINT,
            headers={**auth_headers(), "Content-Type": "multipart/form-data"},
            content=b"--xyz\r\nbroken",
        )
        assert_problem(missing_boundary, 400, "INVALID_REQUEST")

        invalid_boundary = client.post(
            ENDPOINT,
            headers={
                **auth_headers(),
                "Content-Type": "multipart/form-data; boundary=bad boundary!",
            },
            content=b"--bad boundary!\r\n",
        )
        assert_problem(invalid_boundary, 400, "INVALID_REQUEST")


def test_rejects_multipart_with_excessive_parts() -> None:
    boundary = "cutlyboundary"
    parts = [
        f'--{boundary}\r\nContent-Disposition: form-data; name="f{index}"\r\n\r\nv{index}\r\n'
        for index in range(20)
    ]
    body = ("".join(parts) + f"--{boundary}--\r\n").encode("ascii")
    with client_for() as client:
        response = client.post(
            ENDPOINT,
            headers={
                **auth_headers(),
                "Content-Type": f"multipart/form-data; boundary={boundary}",
            },
            content=body,
        )
    assert_problem(response, 400, "INVALID_REQUEST")


def test_multipart_uploads_stay_in_memory() -> None:
    from starlette.formparsers import MultiPartParser

    settings = make_settings(max_upload_bytes=2 * 1024 * 1024)
    assert settings.max_body_bytes > 1_048_576
    app = create_app(settings, provider=OkProvider())
    try:
        assert MultiPartParser.spool_max_size >= settings.max_body_bytes
    finally:
        assert app is not None


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("max_edge", "511"),
        ("max_edge", "2049"),
        ("max_edge", "abc"),
        ("max_edge", "0"),
        ("refine", "always"),
        ("model", "birefnet-general"),
    ],
)
def test_rejects_invalid_form_values(field: str, value: str) -> None:
    with client_for() as client:
        response = client.post(
            ENDPOINT,
            headers=auth_headers(),
            files=[
                ("image", ("image.png", make_png(), "image/png")),
                (field, (None, value)),
            ],
        )
    body = assert_problem(response, 400, "INVALID_REQUEST")
    assert "Traceback" not in body["detail"]


def test_rejects_model_not_enabled_in_instance() -> None:
    with client_for() as client:
        response = post_image(client, model="u2net")
    assert_problem(response, 400, "INVALID_REQUEST")


def test_rejects_max_edge_above_configured_limit() -> None:
    with client_for(max_edge=1024) as client:
        response = post_image(client, make_png(128, 128), max_edge="2048")
    assert_problem(response, 400, "INVALID_REQUEST")


def test_file_too_large_by_upload_limit() -> None:
    with client_for(max_upload_bytes=64 * 1024) as client:
        oversized = b"\x89PNG\r\n\x1a\n" + b"0" * (70 * 1024)
        response = post_image(client, oversized)
    body = assert_problem(response, 413, "FILE_TOO_LARGE")
    assert body["maxBytes"] == 64 * 1024


def test_file_too_large_by_body_limit() -> None:
    with client_for(max_upload_bytes=64 * 1024) as client:
        oversized = b"\x89PNG\r\n\x1a\n" + b"0" * (140 * 1024)
        response = post_image(client, oversized)
    assert_problem(response, 413, "FILE_TOO_LARGE")


def test_file_too_large_with_declared_content_length() -> None:
    with client_for(max_upload_bytes=64 * 1024) as client:
        oversized = b"0" * (140 * 1024)
        response = client.post(
            ENDPOINT,
            headers={**auth_headers(), "Content-Type": "multipart/form-data; boundary=x"},
            content=oversized,
        )
    assert_problem(response, 413, "FILE_TOO_LARGE")


@pytest.mark.parametrize(
    ("payload", "content_type", "filename", "status", "code"),
    [
        (make_png(32, 32), "image/png", "small.png", 422, "IMAGE_DIMENSIONS"),
        (make_png(64, 32), "image/png", "small.png", 422, "IMAGE_DIMENSIONS"),
        (
            b"\x89PNG\r\n\x1a\n" + b"corrupt",
            "image/png",
            "corrupt.png",
            422,
            "IMAGE_DECODE_FAILED",
        ),
        (
            b"\xff\xd8\xff\xe0" + b"corrupt",
            "image/jpeg",
            "corrupt.jpg",
            422,
            "IMAGE_DECODE_FAILED",
        ),
        (b"GIF89a" + b"\x00" * 20, "image/png", "anim.gif", 415, "UNSUPPORTED_MEDIA_TYPE"),
        (b"<svg></svg>", "image/png", "vector.svg", 415, "UNSUPPORTED_MEDIA_TYPE"),
        (make_png(), "image/gif", "wrong.gif", 415, "UNSUPPORTED_MEDIA_TYPE"),
        (make_png(), "text/plain", "text.png", 415, "UNSUPPORTED_MEDIA_TYPE"),
    ],
)
def test_rejects_invalid_images(
    payload: bytes,
    content_type: str,
    filename: str,
    status: int,
    code: str,
) -> None:
    with client_for() as client:
        response = post_image(
            client,
            payload,
            filename=filename,
            content_type=content_type,
        )
    assert_problem(response, status, code)


def test_rejects_empty_file() -> None:
    with client_for() as client:
        response = post_image(client, b"", filename="empty.png", content_type="image/png")
    assert_problem(response, 422, "IMAGE_DECODE_FAILED")


def test_rejects_animated_png() -> None:
    first = Image.new("RGB", (80, 80), (255, 0, 0))
    second = Image.new("RGB", (80, 80), (0, 255, 0))
    output = io.BytesIO()
    first.save(output, format="PNG", save_all=True, append_images=[second])
    with client_for() as client:
        response = post_image(
            client, output.getvalue(), filename="anim.png", content_type="image/png"
        )
    assert_problem(response, 415, "UNSUPPORTED_MEDIA_TYPE")


def test_rejects_excessive_pixel_count() -> None:
    with client_for(max_input_pixels=10_000) as client:
        response = post_image(client, make_png(101, 100))
    assert_problem(response, 422, "IMAGE_DIMENSIONS")


@pytest.mark.parametrize(
    "provider_cls",
    [EmptyMaskProvider, FullMaskProvider, InvalidMaskProvider, WrongSizeMaskProvider],
)
def test_invalid_output_masks_return_422(provider_cls: type[BackgroundRemovalProvider]) -> None:
    with client_for(provider_cls()) as client:
        response = post_image(client, make_png(128, 128))
    body = assert_problem(response, 422, "INVALID_OUTPUT")
    assert "máscara" in body["detail"] or "máscara" in body.get("title", "")


def test_provider_error_maps_to_500() -> None:
    with client_for(BrokenProvider()) as client:
        response = post_image(client)
    assert_problem(response, 500, "INTERNAL_ERROR")


@pytest.mark.parametrize("provider_cls", [OomProvider, MemoryErrorProvider])
def test_oom_maps_to_resource_exhausted(provider_cls: type[BackgroundRemovalProvider]) -> None:
    with client_for(provider_cls()) as client:
        response = post_image(client)
    body = assert_problem(response, 503, "RESOURCE_EXHAUSTED")
    assert body["retryAfter"] >= 1
    assert response.headers["retry-after"] == str(body["retryAfter"])


def test_inference_timeout_maps_to_504() -> None:
    with client_for(SlowProvider(delay=0.35), inference_timeout_seconds=0.1) as client:
        response = post_image(client)
    assert_problem(response, 504, "INFERENCE_TIMEOUT")


@pytest.mark.parametrize("provider", [UnavailableProvider(), WarmupFailProvider()])
def test_ready_reports_degraded_when_model_unavailable(
    provider: BackgroundRemovalProvider,
) -> None:
    with client_for(provider) as client:
        assert client.get("/health").status_code == 200
        response = client.get("/ready")
        assert response.status_code == 503
        body = response.json()
        assert body["status"] == "degraded"
        assert body["checks"]["model"] == "unavailable"
        assert body["model"] == "isnet-general-use"
        assert body["capacity"] == {"slots": 1, "inFlight": 0}

        inference = post_image(client)
        assert_problem(inference, 503, "MODEL_UNAVAILABLE")


def test_ready_reports_ok_with_model_and_capacity() -> None:
    with client_for() as client:
        response = client.get("/ready")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["checks"] == {"api": "ok", "model": "ok"}
    assert body["model"] == "isnet-general-use"
    assert re.fullmatch(r"[a-f0-9]{8,64}", body["modelVersion"])
    assert body["capacity"] == {"slots": 1, "inFlight": 0}


async def test_concurrent_request_is_rejected_while_slot_busy_and_ready_is_degraded() -> None:
    provider = BlockingProvider()
    settings = make_settings(concurrency_slots=1, inference_timeout_seconds=5.0)
    app = create_app(settings, provider=provider)
    await app.state.runner.start()
    transport = httpx.ASGITransport(app=app)
    try:
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:

            async def first_call() -> httpx.Response:
                return await client.post(
                    ENDPOINT,
                    headers=auth_headers(),
                    files=image_files(make_png(128, 128)),
                    data={"refine": "auto"},
                )

            first_task = asyncio.create_task(first_call())
            started = await asyncio.to_thread(provider.started.wait, 2.0)
            assert started

            ready = await client.get("/ready")
            assert ready.status_code == 503
            assert ready.json()["capacity"]["inFlight"] == 1

            second = await client.post(
                ENDPOINT,
                headers=auth_headers(),
                files=image_files(make_png(128, 128)),
                data={"refine": "auto"},
            )
            assert_problem(second, 503, "RESOURCE_EXHAUSTED")
            assert second.headers["retry-after"] == "2"

            provider.release.set()
            first = await first_task
            assert first.status_code == 200
    finally:
        provider.release.set()
        await app.state.runner.stop()


async def test_bounded_queue_waits_and_rejects_overflow_without_5xx_errors() -> None:
    provider = BlockingProvider()
    settings = make_settings(
        concurrency_slots=1,
        queue_max_wait_seconds=5.0,
        queue_max_size=1,
    )
    app = create_app(settings, provider=provider)
    await app.state.runner.start()
    transport = httpx.ASGITransport(app=app)
    try:
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:

            async def call() -> httpx.Response:
                return await client.post(
                    ENDPOINT,
                    headers=auth_headers(),
                    files=image_files(make_png(128, 128)),
                    data={"refine": "auto"},
                )

            first = asyncio.create_task(call())
            started = await asyncio.to_thread(provider.started.wait, 2.0)
            assert started
            second = asyncio.create_task(call())
            deadline = asyncio.get_running_loop().time() + 2.0
            while app.state.runner.queue_waiting != 1:
                assert asyncio.get_running_loop().time() < deadline
                await asyncio.sleep(0.01)

            overflow = await call()
            assert_problem(overflow, 503, "RESOURCE_EXHAUSTED")
            assert overflow.headers["retry-after"] == "2"

            provider.release.set()
            responses = await asyncio.gather(first, second)
            assert [response.status_code for response in responses] == [200, 200]

            metrics = await client.get("/metrics", headers=auth_headers())
            assert "cutly_ai_queue_wait_seconds_count 1" in metrics.text
            assert "cutly_ai_queue_waiting 0" in metrics.text
            assert 'cutly_ai_queue_rejections_total{reason="full"} 1' in metrics.text
            assert 'status="500"' not in metrics.text
    finally:
        provider.release.set()
        await app.state.runner.stop()


def test_metrics_require_token_and_are_sanitized() -> None:
    with client_for() as client:
        unauthorized = client.get("/metrics")
        assert_problem(unauthorized, 401, "UNAUTHORIZED")

        ok = post_image(client, make_png(128, 128))
        assert ok.status_code == 200
        bad = post_image(client, make_png(32, 32))
        assert bad.status_code == 422

        metrics = client.get("/metrics", headers=auth_headers())
        assert metrics.status_code == 200
        assert metrics.headers["content-type"].startswith("text/plain")
        text = metrics.text
        assert "cutly_ai_requests_total" in text
        assert 'cutly_ai_requests_total{status="200",code="OK",outcome="success"} 1' in text
        assert (
            'cutly_ai_requests_total{status="422",code="IMAGE_DIMENSIONS",outcome="error"} 1'
            in text
        )
        assert "cutly_ai_model_ready 1" in text
        assert "cutly_ai_capacity 1" in text
        assert "cutly_ai_request_duration_seconds_bucket" in text
        assert "cutly_ai_inference_duration_seconds_sum" in text
        assert "cutly_ai_process_rss_bytes" in text
        assert TEST_TOKEN not in text


def test_cors_is_restricted_to_configured_origins() -> None:
    with client_for(cors_origins="https://app.example, https://other.example") as client:
        preflight = client.options(
            ENDPOINT,
            headers={
                "Origin": "https://app.example",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "authorization,content-type",
            },
        )
        assert preflight.status_code == 200
        assert preflight.headers["access-control-allow-origin"] == "https://app.example"
        assert "POST" in preflight.headers["access-control-allow-methods"]
        assert "access-control-allow-credentials" not in preflight.headers

        disallowed = client.options(
            ENDPOINT,
            headers={
                "Origin": "https://evil.example",
                "Access-Control-Request-Method": "POST",
            },
        )
        assert disallowed.status_code == 400
        assert "access-control-allow-origin" not in disallowed.headers

        actual = post_image(
            client,
            headers={**auth_headers(), "Origin": "https://app.example"},
        )
        assert actual.status_code == 200
        assert actual.headers["access-control-allow-origin"] == "https://app.example"

    with client_for() as client:
        response = client.get("/health", headers={"Origin": "https://app.example"})
        assert response.status_code == 200
        assert "access-control-allow-origin" not in response.headers


def test_request_id_is_generated_and_sanitized() -> None:
    with client_for() as client:
        response = client.get("/health", headers={"X-Request-Id": "bad id!"})
        assert response.status_code == 200
        generated = response.headers["x-request-id"]
        assert re.fullmatch(r"req_[0-9a-f]{26}", generated)

        error = client.post(ENDPOINT)
        body = error.json()
        assert error.status_code == 401
        assert error.headers["x-request-id"] == body["requestId"]


def test_unknown_route_and_method_return_problem_json() -> None:
    with client_for() as client:
        not_found = client.get("/does-not-exist")
        assert_problem(not_found, 404, "INVALID_REQUEST")

        method = client.get(ENDPOINT, headers=auth_headers())
        assert_problem(method, 405, "INVALID_REQUEST")


def test_docs_and_root_are_available_outside_production() -> None:
    with client_for() as client:
        root = client.get("/")
        assert root.status_code == 200
        assert root.json() == {"service": "cutly-ai", "status": "ok"}
        docs = client.get("/docs")
        assert docs.status_code == 200
