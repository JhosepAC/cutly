# Contratos OpenAPI — Cutly

Contratos versionados de la API pública (BFF) y del servicio interno de
inferencia. Son la fuente de verdad para el código de F03 en adelante.

| Archivo | Ámbito | Consumidor | Autenticación |
|---|---|---|---|
| `cutly-api.v1.yaml` | API pública `/api/v1` | Navegador | Cookie anónima + CSRF (solo operaciones de escritura) |
| `cutly-ai.v1.yaml` | Servicio de inferencia `/v1` | BFF | Token de servicio (`Authorization: Bearer`) |

## Reglas del contrato

- **OpenAPI 3.1**, JSON Schema 2020-12.
- Los errores usan `application/problem+json` con un `code` estable; el catálogo
  vive en la documentación de arquitectura (no versionada).
- Los cambios incompatibles requieren una versión nueva (`v2`), no una edición
  de `v1`.
- Añadir campos opcionales o nuevos códigos de error es compatible.
- El payload de subida está limitado a **4 MiB** (bajo el límite de 4,5 MB de
  Vercel) y la respuesta PNG se devuelve de forma **streameada**.
- El servicio de IA no es público: se despliega en red privada y exige token.

## Validación

```bash
python -m pip install openapi-spec-validator pyyaml
python - <<'PY'
from openapi_spec_validator import validate
import yaml

for path in ("openapi/cutly-api.v1.yaml", "openapi/cutly-ai.v1.yaml"):
    with open(path, encoding="utf-8") as fh:
        validate(yaml.safe_load(fh))
    print(f"OK {path}")
PY
```

En CI (F03) esta validación se ejecuta en cada PR que toque `openapi/`.

## Versionado

La versión del documento (`info.version`) sigue el contrato, no el producto.
`v1` se mantiene mientras exista un cliente que lo consuma. Los cambios de
producto que no alteran el contrato no cambian esta versión.
