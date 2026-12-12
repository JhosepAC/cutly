# Wireframes y mapa de estados — F04

> **Estado:** cerrado para revisión. El prototipo de alta fidelidad implementa
> estos wireframes en `design/prototype/index.html`.
> **Fecha:** 2026-12-11

Los wireframes son la estructura; el prototipo añade tokens, tipografía, copy,
temas y comportamiento. Cualquier diferencia entre ambos se resuelve a favor del
prototipo validado y se registra en `DECISIONS.md`.

## 1. Mapa de estados

### 1.1 Los 10 estados principales

| #   | Estado         | Pantalla  | Acción principal                  | Salidas                         |
| --- | -------------- | --------- | --------------------------------- | ------------------------------- |
| 1   | **Inicial**    | Landing   | Elegir/arrastrar/pegar imagen     | Validando                       |
| 2   | **Validando**  | Workspace | Esperar                           | Lista / Inválido                |
| 3   | **Inválido**   | Landing   | Elegir otro archivo               | Validando                       |
| 4   | **Lista**      | Workspace | Quitar fondo                      | Procesando                      |
| 5   | **Procesando** | Workspace | Esperar / cancelar                | Resultado / Error / Lista       |
| 6   | **Resultado**  | Workspace | Editar fondo / descargar          | Editor / Exportando             |
| 7   | **Editor**     | Workspace | Elegir fondo / ajustar            | Comparar / Exportando / Inicial |
| 8   | **Exportando** | Diálogo   | Esperar                           | Descargado / Editor             |
| 9   | **Descargado** | Workspace | Descargar otra vez / nueva imagen | Exportando / Inicial            |
| 10  | **Error**      | Workspace | Reintentar / cambiar imagen       | Procesando / Inicial            |

### 1.2 Estados transversales del prototipo

| Estado            | Tipo                    | Propósito                                | Prototipo   |
| ----------------- | ----------------------- | ---------------------------------------- | ----------- |
| `processing-long` | Variante de progreso    | Mensaje si supera ~10 s                  | Selector 06 |
| `rate-limit`      | Error recuperable (429) | Espera con cuenta atrás y salida         | Selector 13 |
| `offline`         | Estado de red           | Seguir editando/exportando lo ya cargado | Selector 14 |
| `ai`              | Variante del editor     | Fondo IA con divulgación explícita       | Selector 15 |
| `unsaved`         | Diálogo de salida       | Confirmar pérdida de cambios             | Selector 16 |
| `privacy`         | Diálogo informativo     | Aviso de privacidad sin bloquear         | Selector 17 |
| `invalid`         | Error de archivo        | Mensaje accionable bajo la dropzone      | Selector 02 |

El selector del prototipo expone **17 estados** en total. No son 17 pantallas
distintas: son 10 estados principales más variantes, errores y diálogos.

### 1.3 Transiciones permitidas

```text
Landing ──archivo──> Validando
Validando ──válido──> Lista
Validando ──inválido──> Inválido (landing)
Inválido ──otro archivo──> Validando
Lista ──quitar fondo──> Procesando
Procesando ──éxito──> Resultado
Procesando ──cancelar──> Lista
Procesando ──fallo──> Error
Procesando ──429──> Rate limit
Error ──reintentar──> Procesando
Error ──cambiar imagen──> Landing
Rate limit ──espera 0──> Procesando
Resultado ──editar──> Editor
Resultado ──descargar──> Exportando
Editor ──comparar──> Comparando
Comparando ──volver──> Editor
Editor ──descargar──> Exportando
Exportando ──éxito──> Descargado
Exportando ──cancelar/fallo──> Editor
Descargado ──seguir editando──> Editor
Descargado ──nueva imagen──> Landing
Editor/Resultado ──nueva imagen con cambios──> Unsaved
Unsaved ──seguir editando──> Editor
Unsaved ──salir sin descargar──> Landing
Cualquier estado con resultado ──sin red──> Offline
Offline ──reintentar──> Resultado
```

Reglas:

- Ningún estado deja al usuario sin una acción siguiente.
- Cancelar procesamiento conserva la imagen y vuelve a **Lista**.
- Error y rate limit conservan la imagen en memoria.
- Descargado no destruye el editor.
- Salir con cambios sin descargar siempre pide confirmación.
- El aviso de privacidad es informativo, no un muro de consentimiento.

## 2. Wireframes desktop

### 2.1 Landing

```text
┌──────────────────────────────────────────────────────────────────────┐
│ cutly                         Cómo funciona   Privacidad   Tema      │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│  RECORTE CON IA · SIN CUENTA          ┌──────────────────────────┐  │
│                                       │  ANTES  │  DESPUÉS      │  │
│  Quita el fondo.                      │         │               │  │
│  Elige el contexto.                   │  retrato de ejemplo       │  │
│                                       │         │               │  │
│  Sube una foto…                       └──────────────────────────┘  │
│                                                                      │
│  ┌──────────────────────────────┐     Ejemplo ilustrativo F04       │
│  │  ↑  Arrastra una imagen aquí │                                   │
│  │     o elige un archivo       │                                   │
│  │  JPG, PNG o WebP · 15 MB     │                                   │
│  └──────────────────────────────┘                                   │
│  🔒 Se procesa en memoria…                                           │
│                                                                      │
├──────────────────────────────────────────────────────────────────────┤
│ 01 Sin registro     02 Sin almacenamiento     03 Exporta PNG o JPG   │
├──────────────────────────────────────────────────────────────────────┤
│  TRES PASOS                                                          │
│  01 Sube              02 Recorta              03 Compón              │
├──────────────────────────────────────────────────────────────────────┤
│  UN RECORTE, TODOS LOS CONTEXTOS                                     │
│  [Estudio lima]       [Degradado arena]       [Papel editorial]      │
├──────────────────────────────────────────────────────────────────────┤
│  PRIVACIDAD POR DISEÑO                                               │
│  [🔒]  Tu imagen no se queda aquí.          ✓ Sin cuenta            │
├──────────────────────────────────────────────────────────────────────┤
│  FAQ                                                                 │
│  + ¿Qué formatos acepta?                                             │
│  + ¿Necesito crear una cuenta?                                       │
├──────────────────────────────────────────────────────────────────────┤
│  CTA final: Subir imagen                                             │
├──────────────────────────────────────────────────────────────────────┤
│  cutly · Privacidad · Términos · Licencias                           │
└──────────────────────────────────────────────────────────────────────┘
```

Intención: una sola decisión (subir), ejemplo honesto antes/después, límites
visibles antes de elegir el archivo y privacidad sin bloquear.

### 2.2 Workspace / lista para recortar

```text
┌──────────────────────────────────────────────────────────────────────┐
│ cutly │ EDITOR                    + Nueva        ↓ Descargar    Tema  │
├──────────────────────────────────────────────────────────────────────┤
│  ● LISTA PARA RECORTAR                     Comparar      Ajustar     │
│                                                                      │
│  ┌─────────────────────────────┐   ┌──────────────────────────────┐  │
│  │                             │   │ PASO 01 DE 02                │  │
│  │   preview original          │   │ Tu imagen está lista         │  │
│  │   4:5, sin recortar         │   │ ┌────┬─────────────────────┐ │  │
│  │                             │   │ │mini│ retrato.jpg          │ │  │
│  │                             │   │ │    │ 2048×2560 · 3,4 MB  │ │  │
│  │                             │   │ └────┴─────────────────────┘ │  │
│  │                             │   │ [ Quitar fondo ]             │  │
│  │                             │   │ [ Elegir otra imagen ]       │  │
│  └─────────────────────────────┘   │ 🔒 Se procesa en memoria     │  │
│  archivo · dimensiones             └──────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

### 2.3 Procesando

```text
┌──────────────────────────────────────────────────────────────────────┐
│  ● QUITANDO EL FONDO                       Comparar      Ajustar     │
│                                                                      │
│  ┌─────────────────────────────┐   ┌──────────────────────────────┐  │
│  │  imagen original + blur     │   │ PASO 01 DE 02                │  │
│  │  ┌───────────────────────┐  │   │ Quitando el fondo            │  │
│  │  │  ◌  Quitando el fondo │  │   │ ✓ Comprobando imagen         │  │
│  │  │  barra indeterminada  │  │   │ ✓ Subiendo la copia          │  │
│  │  │  [ Cancelar ]         │  │   │ ● Quitando el fondo          │  │
│  │  └───────────────────────┘  │   │ ○ Refinando bordes           │  │
│  │                             │   │ ○ Listo                      │  │
│  └─────────────────────────────┘   │ [ Cancelar y conservar ]     │  │
│                                     └──────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

Si supera ~10 s se añade, sin bloquear: «Está tardando un poco más de lo
habitual. Seguimos trabajando; puedes esperar o cancelar.»

### 2.4 Resultado

```text
┌──────────────────────────────────────────────────────────────────────┐
│ cutly │ EDITOR                    + Nueva        ↓ Descargar    Tema  │
├──────────────────────────────────────────────────────────────────────┤
│  ● RESULTADO LISTO                         Comparar      Ajustar     │
│  ┌─────────────────────────────┐   ┌──────────────────────────────┐  │
│  │ Listo                       │   │ PASO 02 DE 02                │  │
│  │   checkerboard + sujeto     │   │ Fondo eliminado              │  │
│  │   (transparencia)           │   │ [ Editar fondo ]             │  │
│  │                             │   │ [ Comparar antes/después ]   │  │
│  │                             │   │ [ Descargar PNG ]            │  │
│  └─────────────────────────────┘   │ ✓ Transparencia limpia       │  │
│  Resultado · 2048×2560 · PNG       │ ✓ Sin metadatos              │  │
└──────────────────────────────────────────────────────────────────────┘
```

El checkerboard solo existe en preview; nunca se exporta.

### 2.5 Editor

```text
┌──────────────────────────────────────────────────────────────────────┐
│ cutly │ EDITOR                    + Nueva        ↓ Descargar    Tema  │
├──────────────────────────────────────────────────────────────────────┤
│  ● EDITANDO EL FONDO                       Comparar      Ajustar     │
│  ┌─────────────────────────────┐   ┌──────────────────────────────┐  │
│  │                             │   │ FONDO                        │  │
│  │   composición en vivo       │   │ [Color][Degradado][Fondos]   │  │
│  │   fondo + sujeto            │   │ [Subir][IA Beta]             │  │
│  │                             │   │ Colores de estudio           │  │
│  │   (checkerboard si no hay   │   │ [▨][lima][arena]             │  │
│  │    fondo seleccionado)      │   │ [salvia][tinta][melocotón]   │  │
│  │                             │   │ [cielo]                      │  │
│  │                             │   │ Color personalizado  #C6F24E │  │
│  │                             │   │ ───────────────────────────  │  │
│  │                             │   │ Ajustar encuadre  Restablecer│  │
│  │                             │   │ Tamaño  [────●────] 100%     │  │
│  └─────────────────────────────┘   │ Horizontal [──●──] 0         │  │
│  Composición · Lima                │ Vertical   [──●──] 0         │  │
│  Ver antes / después               │ [Centrar][Ajustar][Cubrir]   │  │
│                                     │ [Deshacer][Rehacer]          │  │
└──────────────────────────────────────────────────────────────────────┘
```

Contrato: el panel nunca tapa el canvas en desktop; en móvil se convierte en
bottom sheet. La selección de fondo se marca con borde + check, no solo color.

### 2.6 Comparación

```text
┌──────────────────────────────────────────────────────────────────────┐
│  ● COMPARANDO ANTES / DESPUÉS              Comparar      Ajustar     │
│  ┌─────────────────────────────┐   ┌──────────────────────────────┐  │
│  │ ANTES          │  DESPUÉS   │   │ COMPARACIÓN                  │  │
│  │                │            │   │ Antes / Después              │  │
│  │   original     │  compuesto │   │ Arrastra el tirador…         │  │
│  │        ◐───────┼──────────  │   │ Posición [──────●──]         │  │
│  │                │            │   │ [ Volver al editor ]         │  │
│  └─────────────────────────────┘   │ [ Descargar ]                │  │
│  Antes / Después · flechas         └──────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

En móvil el control de comparación vive en el sheet; el tirador también responde
a las flechas del teclado.

### 2.7 Exportación

```text
┌──────────────────────────────────────────────────────────────┐
│ EXPORTAR                                                [×]  │
│ Descargar imagen                                             │
│                                                              │
│ Formato                                                      │
│ [ PNG           ] [ JPG           ] [ WebP          ]        │
│ [ Transparencia ] [ Con fondo     ] [ Transparencia ]        │
│ [ Recomendado   ] [ Más ligero    ] [ Experimental  ]        │
│                                                              │
│ Tamaño                                                       │
│ [ Original ] [ 2048 px ] [ Alta (16 MP) ]                    │
│                                                              │
│ Calidad [────────●──] 90%   (solo JPG/WebP)                  │
│                                                              │
│ Dimensiones 2048×2560 · Peso ~2,8 MB · Transparencia Sí      │
│ Se eliminan los metadatos. Nombre generado de forma segura.  │
│                                                              │
│                                  [ Cancelar ] [ Descargar ]  │
└──────────────────────────────────────────────────────────────┘
```

«Alta (16 MP)» se usa en la UI en lugar de «4096 px» para no contradecir el
límite técnico de 16 MP.

### 2.8 Error, rate limit y sin conexión

```text
Error de procesamiento                 Rate limit (429)
┌───────────────────────────┐          ┌───────────────────────────┐
│ ⚠ El recorte no terminó   │          │ ⚠ Espera un momento       │
│ Hubo un problema temporal │          │ Varios recortes seguidos  │
│ Tu archivo sigue aquí.    │          │ Podrás reintentar 01:59   │
│ [ Reintentar ]            │          │ [ Reintentar en 01:59 ]   │
│ [ Cambiar imagen ]        │          │ [ Cambiar imagen ]        │
│ ▸ Detalles técnicos       │          │ [ Seguir editando ]       │
└───────────────────────────┘          └───────────────────────────┘

Sin conexión (banner sobre el resultado)
┌──────────────────────────────────────────────────────────────┐
│ ⚠ Sin conexión. Puedes seguir editando y exportar lo que    │
│   ya tienes.                                  [ Reintentar ] │
└──────────────────────────────────────────────────────────────┘
```

### 2.9 Cambios sin descargar

```text
┌──────────────────────────────────────────────────────────────┐
│ CAMBIOS SIN DESCARGAR                                   [×]  │
│ ¿Salir sin descargar?                                        │
│ Has ajustado el fondo o el encuadre. Si sales ahora,         │
│ perderás esos cambios.                                       │
│                                                              │
│ [ Seguir editando ]  ← acción segura, primaria               │
│ [ Salir sin descargar ]                                      │
└──────────────────────────────────────────────────────────────┘
```

La acción segura es la primaria; salir no se presenta como recomendado.

## 3. Wireframes móvil

### 3.1 Landing móvil

```text
┌──────────────────────────────┐
│ cutly                  Tema  │
├──────────────────────────────┤
│ RECORTE CON IA · SIN CUENTA  │
│ Quita el fondo.              │
│ Elige el contexto.           │
│ Sube una foto…               │
│                              │
│ ┌──────────────────────────┐ │
│ │ ↑ Arrastra una imagen    │ │
│ │   o elige un archivo     │ │
│ │ JPG, PNG o WebP · 15 MB  │ │
│ └──────────────────────────┘ │
│ 🔒 Se procesa en memoria     │
│                              │
│ ┌──────────────────────────┐ │
│ │  ejemplo antes/después   │ │
│ └──────────────────────────┘ │
│                              │
│ 01 Sube · 02 Recorta · 03…   │
│ [ Contexto 1 ]               │
│ [ Contexto 2 ]               │
│ [ Privacidad ]               │
│ FAQ acordeón                 │
│ [ Subir imagen ]             │
└──────────────────────────────┘
```

Sin scroll horizontal. La dropzone y el CTA final son de ancho completo.

### 3.2 Workspace móvil con bottom sheet

```text
┌──────────────────────────────┐
│ cutly              +   ↓     │
├──────────────────────────────┤
│ ● EDITANDO EL FONDO          │
│          Comparar   Ajustar  │
│ ┌──────────────────────────┐ │
│ │                          │ │
│ │      composición         │ │
│ │                          │ │
│ │      (4:5)               │ │
│ │                          │ │
│ └──────────────────────────┘ │
│ Ver antes / después          │
├──────────────────────────────┤
│  ┌────────────────────────┐  │
│  │        ─────           │  │  ← bottom sheet
│  │ Editar              ×  │  │
│  │ FONDO                  │  │
│  │ [Color][Degradado][…]  │  │
│  │ [lima][arena][salvia]  │  │
│  │ …                      │  │
│  │ Ajustar encuadre       │  │
│  └────────────────────────┘  │
├──────────────────────────────┤
│  Fondo     Comparar   ↓ Descargar │
└──────────────────────────────┘
```

- El sheet mide como máximo `86dvh`, con scroll interno y cabecera sticky.
- La barra inferior queda cubierta por el sheet mientras está abierto y vuelve
  al cerrarlo.
- Targets táctiles ≥44 px.
- El foco queda atrapado en el sheet; `Escape`, el aspa o el backdrop lo cierran
  y devuelven el foco al disparador.

### 3.3 Estados móviles

- **Procesando:** overlay centrado con cancelar; el sheet no se abre.
- **Resultado:** barra inferior con «Editar fondo» como acción primaria.
- **Exportando:** diálogo a ancho completo con margen de 10 px.
- **Error/rate limit:** mensaje y acciones en el panel; en móvil el panel se abre
  como sheet si hay que actuar.
- **Sin conexión:** banner sobre el stage; se puede seguir editando.

## 4. Diferencias previstas para F05+

| Elemento    | F04                  | F05+                                |
| ----------- | -------------------- | ----------------------------------- |
| Retrato     | SVG ilustrativo      | Fotografía real con licencia        |
| Fondo IA    | Simulación de estado | Feature flag real y proveedor       |
| Biblioteca  | 4 patrones CSS       | Assets reales con licencia          |
| Exportación | Diálogo simulado     | Canvas real y descarga              |
| Gestos      | Botones/sliders      | Pan/pinch si no rompe accesibilidad |
| Legal       | Enlaces placeholder  | Textos legales revisados            |

Estas diferencias no cambian la estructura de estados ni el contrato de
accesibilidad.
