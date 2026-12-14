# Carga, validación y normalización de imágenes — F06

> **Estado:** implementada y finalizada el 2026-12-14.
> **Código:** `apps/web/src/lib/image/`, `apps/web/src/hooks/use-image-paste.ts`.
> **UI:** `apps/web/src/components/ui/dropzone.tsx`,
> `apps/web/src/components/workspace/`.
> **Alcance:** F06 hace **reales** la lectura, la validación, la orientación EXIF,
> la preview y el downscale en el navegador. El recorte con IA, la composición y
> la exportación siguen siendo **simulados** y así se etiquetan en la UI.

## 1. Objetivo y límites

El usuario debe poder elegir una imagen por selector, arrastre o portapapeles y
ver una preview correcta, con errores accionables y sin fugas de memoria. El
archivo original **nunca sale del navegador** en esta fase: no hay subida al BFF
ni al servicio de IA (F07/F08).

| Límite                         | Valor                    | Fuente                                   |
| ------------------------------ | ------------------------ | ---------------------------------------- |
| Peso máximo del original       | 15 MB (15 728 640 bytes) | `defaultAppConfig.limits.maxSourceBytes` |
| Píxeles máximos                | 20 MP (20 000 000)       | `maxInputPixels`                         |
| Dimensiones mínimas            | 64 × 64 px               | `minWidth` / `minHeight`                 |
| Lado mayor para inferencia     | 2048 px                  | `inferenceMaxEdge`                       |
| Presupuesto de inferencia      | 4 MiB                    | `maxUploadBytes`                         |
| Preview                        | 1600 px de lado mayor    | `previewMaxEdge`                         |
| Formatos de entrada            | JPEG, PNG, WebP          | `formats.input`                          |
| Formatos de salida normalizada | WebP o JPEG              | `EncodedType`                            |

Quedan fuera del MVP: SVG, GIF, WebP animado y HEIC/HEIF. No se acepta ningún
formato por extensión: la extensión no participa en la decisión.

## 2. Arquitectura

La capa de imagen se divide en dos mitades para poder probar la seguridad sin
DOM y el pipeline sin mocks de validación.

| Módulo              | Responsabilidad                                                                    | Depende del navegador |
| ------------------- | ---------------------------------------------------------------------------------- | --------------------- |
| `types.ts`          | Contratos estables: `SourceImage`, `PendingImage`, `InvalidReason`, `ImageLimits`. | No                    |
| `magic.ts`          | Firma real (magic bytes), detección de SVG/HEIC/GIF y de animación en PNG/WebP.    | No                    |
| `dimensions.ts`     | Dimensiones desde cabeceras JPEG/PNG/WebP sin decodificar.                         | No                    |
| `exif.ts`           | Orientación EXIF 1–8 desde el bloque APP1/TIFF de JPEG.                            | No                    |
| `validate.ts`       | Orden de validación y traducción a `InvalidReason`.                                | No                    |
| `format.ts`         | Formato de MB/MP y tipos para la UI.                                               | No                    |
| `messages.ts`       | Copy accionable por motivo de rechazo.                                             | No                    |
| `read.ts`           | Lectura completa con `FileReader`, progreso y cancelación.                         | Sí                    |
| `normalize.ts`      | Decodificación, orientación, preview y copia de inferencia.                        | Sí                    |
| `pipeline.ts`       | Orquestación leer → validar → normalizar con `AbortSignal`.                        | Mixto                 |
| `assets.ts`         | Registro único de object URLs y su revocación.                                     | Sí                    |
| `pending-upload.ts` | Puente de un solo uso entre la landing y `/app`.                                   | No                    |

`pipeline.ts` no conoce React ni el store. Devuelve un resultado discriminado:

```ts
type PrepareResult = { ok: true; image: SourceImage } | { ok: false; reason: InvalidReason };
```

La cancelación no se disfraza de archivo dañado: se propaga como `AbortError`.

## 3. Orden de validación

El orden es deliberado y barato primero:

1. **Tamaño cero o superior a 15 MB** → `damaged` / `size`.
2. **Magic bytes** → SVG (`svg`), HEIC (`heic`), GIF (`animated`) o formato no
   admitido (`format`).
3. **Animación** en PNG (`acTL`) y WebP (`ANIM`/`ANMF`) → `animated`.
4. **MIME declarado** distinto del formato real → `format`. Se toleran alias
   (`image/jpg`, `image/pjpeg`, `image/x-png`) y MIME vacío/octet-stream.
5. **Cabeceras de dimensiones** ilegibles → `damaged`.
6. **Dimensiones mínimas** → `dimensions`; **píxeles** → `pixels`.
7. **Decodificación real** con `createImageBitmap` → si falla, `damaged`.

La validación de servidor repetirá magic bytes y límites en F07 (defensa en
profundidad).

## 4. Normalización

1. Se decodifica con `createImageBitmap(blob, { imageOrientation: "from-image" })`.
2. Si el navegador no soporta la opción, se decodifica en crudo y se aplican las
   transformaciones EXIF 1–8 manualmente sobre canvas.
3. Se calculan las dimensiones visibles (intercambiando ancho/alto para
   orientaciones 5–8).
4. **Preview:** se reduce a 1600 px de lado mayor y se codifica en WebP (calidad
   0.82); si WebP no está disponible, JPEG.
5. **Inferencia:** se reduce a 2048 px de lado mayor y se busca la combinación de
   escala (1 → 0.4) y calidad (0.9 → 0.4) que quepa en 4 MiB. Si WebP no está
   disponible, JPEG.
6. El original nunca se amplía y nunca se modifica.

`SourceImage` conserva `width`/`height` ya orientados, el peso original y
`inferenceBytes`/`inferenceType` listos para F07. La preview se expone como
object URL.

## 5. Ciclo de vida y limpieza

`assets.ts` es el **único** propietario de las object URLs:

- `registerImageAsset` registra una imagen y revoca la URL anterior si cambia.
- `releaseImageAsset` libera una imagen concreta solo si sigue registrada.
- `releaseAllImageAssets` libera todo al reiniciar, reemplazar o desmontar.

El workspace:

- aborta la carga en curso al reemplazar, cancelar o desmontar;
- descarta una preview que llega después de un aborto;
- libera el asset si el store rechaza la imagen;
- reinicia el contador de assets vivos que muestra el diagnóstico.

La prueba E2E de **20 ciclos** de carga/reinicio verifica que el registro vuelve
a 0 assets y que no se acumulan URLs. La medición de heap real en dispositivos
sigue pendiente (§ 8).

## 6. UI y accesibilidad

- `Dropzone` es un `<button>` nativo con nombre «Arrastra una imagen aquí» y un
  input de archivo `sr-only` con `aria-label="Elegir archivo de imagen"`.
- Acepta clic, `Enter`/`Espacio`, arrastre con estado visible, `drop` y pegado
  global con `Ctrl/Cmd+V` mientras `canSelectFile(state)` sea cierto.
- La preview tiene alt «Vista previa de {archivo}»; las dimensiones y el peso se
  muestran en texto.
- Los errores usan `role="alert"` con título y cuerpo accionables; no se
  comunica el estado solo con color.
- El progreso de lectura es real; el proceso y la exportación llevan la etiqueta
  «simulado».
- La landing guarda el `File` elegido en `pending-upload.ts` y navega a `/app`;
  el workspace lo consume una sola vez (diferido un tick para sobrevivir al
  doble montaje de StrictMode).

## 7. Pruebas

| Nivel                  | Cobertura                                                           |
| ---------------------- | ------------------------------------------------------------------- |
| Unitarias puras        | `magic`, `dimensions`, `exif`, `validate`, `format`, `messages`.    |
| Unitarias de navegador | `read`, `normalize`, `pipeline`, `assets`, `pending-upload`.        |
| Hooks                  | `use-image-paste`.                                                  |
| Componentes            | `Dropzone`, `ImagePickerButton`, `Workspace`, `WorkspacePanel`.     |
| E2E                    | selector, drag & drop, pegado, SVG, >15 MB, EXIF 6, 20 ciclos, axe. |

Fixtures: los binarios de test se construyen en memoria (`test-support/images.ts`)
y en el navegador para E2E, sin versionar imágenes.

## 8. Pendiente y fuera de alcance

- **Perfilado real de heap y dispositivos** (Safari iOS, Chrome Android, memoria
  nativa): no automatizable en este entorno. Queda como verificación manual
  pendiente para F14/F15; no se reportan cifras no medidas.
- **Subida al BFF**: F07. La copia de inferencia ya está preparada, pero no se
  envía.
- **Decodificación HEIC**: fuera del MVP; se evalúa más adelante.
- **Recorte, composición y exportación reales**: F08–F12. En F06 siguen
  simulados y etiquetados.
- **Persistencia del workspace**: no existe; el estado vive en memoria.
