# BFF, sesión anónima y límites (F07)

> **Estado:** implementado y verificado el **2026-12-14**.
> **Trazabilidad:** FR-SYS, NFR-SEC, NFR-REL, NFR-PRIV, NFR-OBS.
> **Contratos:** [`openapi/cutly-api.v1.yaml`](../openapi/cutly-api.v1.yaml) y
> [`openapi/cutly-ai.v1.yaml`](../openapi/cutly-ai.v1.yaml).

Este documento describe el comportamiento implementado en las Route Handlers del
BFF. La inferencia real llega en F08; F07 integra el cliente y se prueba contra
un servicio de IA mock.

---

## 1. Endpoints

| Método | Ruta                         | Auth          | Respuesta                                      |
| ------ | ---------------------------- | ------------- | ---------------------------------------------- |
| GET    | `/api/v1/config`             | No            | JSON cacheable 5 min.                          |
| GET    | `/api/v1/session`            | No            | Cookies `cutly_sid`/`cutly_csrf` + token CSRF. |
| POST   | `/api/v1/background-removal` | Cookie + CSRF | PNG streameado, `no-store`.                    |
| GET    | `/api/v1/health`             | No            | Liveness.                                      |
| GET    | `/api/v1/ready`              | No            | Readiness (incluye IA).                        |

No se implementa subida directa al servicio de IA: el payload normalizado cabe en
el límite de Vercel y el BFF puede proxyficarlo sin almacenamiento.

## 2. Sesión anónima

- `cutly_sid` = `id.issuedAt.firma`, con `id` aleatorio de 256 bits y
  HMAC-SHA256. `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age=86400` y `Secure`
  cuando la petición es HTTPS (directa o `X-Forwarded-Proto: https`).
- La firma y la fecha se validan antes de leer la cuota. Si fallan, se emite una
  sesión nueva (T-22). No contiene IP, email ni contadores.
- `GET /api/v1/session` es el bootstrap: reutiliza cookies válidas o emite
  nuevas. Devuelve el token CSRF en JSON porque el cliente debe copiarlo a
  `X-CSRF-Token`.

## 3. Origen y CSRF

Cada mutación exige, en este orden:

1. `Sec-Fetch-Site` distinto de `cross-site`.
2. `Origin`, si viene, dentro de `{origen de la petición, APP_ORIGIN}`.
3. Cookie `cutly_csrf` firmada y no expirada, y cabecera `X-CSRF-Token` idéntica
   (double-submit, comparación en tiempo constante).

Los clientes no navegador (tests, curl) pueden omitir `Origin`, pero siguen
necesitando el token CSRF. Errores: `403 ORIGIN_NOT_ALLOWED` o `403 CSRF_FAILED`.

## 4. Rate limiting

| Nivel  | Límite         | Implementación                   |
| ------ | -------------- | -------------------------------- |
| Sesión | 10/h y 30/día  | Ventana deslizante en memoria.   |
| IP     | 30/h y 100/día | `HMAC-SHA256(IP_HASH_SALT, IP)`. |

- Las claves del mapa son hashes; la IP completa no se guarda ni se registra.
- La respuesta incluye `RateLimit-Limit`, `RateLimit-Remaining`,
  `RateLimit-Reset` y, al bloquear, `429 RATE_LIMITED` con `Retry-After`.
- **Sin Redis** el contador es por instancia y por eso aproximado. Se acepta el
  margen del MVP; si el abuso lo exige, se añade Upstash y pasa a exacto.
- El mapa se poda por ventana y tiene un techo de claves para no crecer sin
  control.

## 5. Límites y validación de la imagen

| Límite               | Valor                      |
| -------------------- | -------------------------- |
| Body multipart total | 4 MiB + 64 KiB de overhead |
| Archivo `image`      | 4 MiB                      |
| Píxeles              | 20 MP                      |
| Mínimo               | 64×64                      |
| Lado mayor           | 2048 px                    |

- `Content-Length` se comprueba, pero además se lee el stream con un tope: el
  header no es de fiar.
- Se acepta un único campo `image`; `refine` (`auto|on|off`) y `maxEdge`
  (512–2048) son opcionales. Cualquier campo extra o imagen múltiple devuelve
  `400 INVALID_REQUEST`.
- La validación reutiliza la capa de F06: magic bytes, animaciones, MIME
  declarado, dimensiones y píxeles. SVG, HEIC, GIF y formatos desconocidos
  devuelven `415`; una imagen corrupta o fuera de rango, `422`.
- No se escribe nada en disco ni se registra el nombre del archivo.

## 6. Cliente de IA y streaming

- `POST {AI_SERVICE_URL}/v1/remove-background` con
  `Authorization: Bearer {AI_SERVICE_TOKEN}` y `X-Request-Id` generado por el BFF.
- Multipart reconstruido con nombre fijo `image`; nunca se reenvía el nombre del
  usuario.
- Timeout total 70 s, 60 s por intento. Se cancela si el navegador cierra la
  conexión (`request.signal`).
- Reintento máximo 1, solo para `500/502` y errores de red. Nunca para 4xx,
  `503` ni `504`.
- El PNG se valida por firma e IHDR con una ventana de 33 bytes y se encadena al
  stream de salida. No se bufferiza el cuerpo completo (T-19).
- Se copian solo cabeceras `X-Cutly-*` conocidas y validadas. La salida lleva
  `Content-Disposition: inline; filename="cutly-cutout.png"`.

## 7. Errores

Todos los errores usan `application/problem+json` con `type`, `title`, `status`,
`code`, `requestId`, `instance` y `retryAfter` cuando aplica. Códigos cubiertos:
`400 INVALID_REQUEST`, `403 ORIGIN_NOT_ALLOWED`, `403 CSRF_FAILED`,
`413 FILE_TOO_LARGE`, `415 UNSUPPORTED_MEDIA_TYPE`,
`422 IMAGE_DECODE_FAILED`, `422 IMAGE_DIMENSIONS`, `429 RATE_LIMITED`,
`500 INTERNAL_ERROR`, `502 INVALID_OUTPUT`, `502 PROVIDER_ERROR`,
`503 MODEL_UNAVAILABLE`, `503 RESOURCE_EXHAUSTED`, `504 INFERENCE_TIMEOUT`.

Los detalles están en español y no incluyen stack traces, rutas internas ni
contenido de la imagen.

## 8. Cabeceras y logs

- Todas las respuestas añaden `X-Content-Type-Options`, `X-Frame-Options`,
  `Referrer-Policy`, `Cross-Origin-Opener-Policy`,
  `Cross-Origin-Resource-Policy` y `Permissions-Policy`. En producción se añade
  HSTS desde `next.config.ts`.
- `X-Request-Id` se genera siempre en servidor con formato `req_` + ULID; se
  ignora el del cliente (T-24).
- Los logs son JSON de una línea con `requestId`, `status`, `durationMs` y
  metadatos acotados. Se descartan IP, nombre de archivo, imagen, base64,
  cookies, tokens y secretos.

## 9. Pruebas

- Unitarias/route: sesión, CSRF, origen, rate limit, body acotado, redacción de
  logs, cliente IA (éxito, 4xx, 5xx, timeout, PNG inválido) y todas las ramas de
  error de la ruta.
- Carga básica: 50 peticiones concurrentes con la misma sesión → 10 aceptadas y
  40 `429` con `Retry-After`.
- E2E: bootstrap de sesión, PNG real streameado contra `e2e/support/ai-mock.mjs`,
  rechazo por CSRF/origen, `415`, `422` y `413`.
- `pnpm verify`, `pnpm test:e2e` y `pnpm design:check` deben quedar en verde.

## 10. Limitaciones conocidas

- Sin Redis no hay rate limit distribuido ni idempotencia real; el
  `Idempotency-Key` se ignora y el flag sigue en `false`.
- La UI de F06 aún no llama a este endpoint; la conexión llega en F08/F09.
- La validación de salida comprueba firma, IHDR y tamaños, no la máscara alpha
  completa; esa comprobación pertenece al servicio de IA (F08).
- El perfilado de heap y la medición en dispositivos reales siguen pendientes
  para F14/F15.
