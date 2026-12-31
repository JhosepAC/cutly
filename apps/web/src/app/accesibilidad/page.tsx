import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/layout/container";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = {
  title: "Accesibilidad",
  description:
    "Declaración de accesibilidad de Cutly: compromiso WCAG 2.2 AA, medidas implementadas, compatibilidad entre navegadores, limitaciones conocidas y contacto.",
};

const UPDATED_AT = "29 de diciembre de 2026";

export default function AccessibilityPage() {
  return (
    <main id="contenido" tabIndex={-1} className="py-12 outline-none sm:py-16">
      <Container narrow>
        <Badge tone="info">Accesibilidad</Badge>
        <h1 className="mt-4 text-[length:var(--text-h1)] leading-[var(--text-h1-line)] font-semibold tracking-[var(--text-h1-tracking)] text-balance text-ink">
          Accesibilidad de Cutly
        </h1>
        <p className="mt-4 text-lg text-ink-secondary">
          Queremos que cualquier persona pueda usar Cutly para quitar el fondo de una imagen y
          componer una nueva, con teclado, lector de pantalla, zoom o dispositivos táctiles. Esta
          página explica nuestro compromiso con las WCAG 2.2 AA, las medidas ya implementadas, la
          compatibilidad prevista y las limitaciones conocidas.
        </p>
        <p className="mt-3 text-xs text-ink-muted">Última actualización: {UPDATED_AT}.</p>

        <h2 className="mt-10 text-xl font-semibold text-ink">
          1. Compromiso y estado de conformidad
        </h2>
        <p className="mt-2 text-sm text-ink-secondary">
          Cutly toma como referencia las{" "}
          <a
            className="font-medium text-link underline underline-offset-4"
            href="https://www.w3.org/TR/WCAG22/"
            rel="noreferrer noopener"
            target="_blank"
          >
            Pautas de Accesibilidad para el Contenido Web (WCAG) 2.2
          </a>{" "}
          en el nivel AA. El estado actual es{" "}
          <strong className="text-ink">parcialmente conforme</strong>: los flujos principales
          (carga, recorte simulado, edición de fondo, comparación y exportación) se han diseñado y
          probado para cumplir el nivel AA, pero aún quedan verificaciones manuales con lectores de
          pantalla reales y dispositivos físicos que se detallan en las limitaciones conocidas.
        </p>

        <h2 className="mt-8 text-xl font-semibold text-ink">2. Medidas implementadas</h2>
        <ul className="mt-3 list-disc space-y-2 pl-6 text-sm text-ink-secondary">
          <li>
            <strong className="text-ink">Estructura semántica:</strong> idioma <code>es</code>, un
            único encabezado principal por página, hitos <code>main</code>, <code>header</code>,{" "}
            <code>footer</code> y <code>nav</code>, y enlace «Saltar al contenido» como primer
            elemento enfocable.
          </li>
          <li>
            <strong className="text-ink">Operación completa con teclado:</strong> el selector de
            archivos se activa con Intro o Espacio; las pestañas del editor se mueven con flechas;
            la comparación usa flechas, RePág/AvPág, Inicio y Fin; hay atajos para restablecer,
            deshacer, rehacer y exportar; Escape cierra diálogos y la hoja móvil. Los diálogos
            atrapan el foco y lo devuelven al control que los abrió.
          </li>
          <li>
            <strong className="text-ink">Foco visible y lógico:</strong> todos los controles
            interactivos muestran un contorno de foco de alto contraste; al cambiar de estado, el
            foco se traslada al título correspondiente si el control enfocado desaparece.
          </li>
          <li>
            <strong className="text-ink">Anuncios para lectores de pantalla:</strong> una región{" "}
            <code>aria-live</code> anuncia cambios de estado y resultados, y los errores y avisos
            críticos usan <code>role=&quot;alert&quot;</code>.
          </li>
          <li>
            <strong className="text-ink">Alternativa textual del canvas:</strong> la composición
            expone nombre y descripción accesibles (fondo, máscara simulada, encuadre y escala),
            texto alternativo dentro del propio canvas y grupos «Antes» y «Después» en la
            comparación. Los controles con atajos declaran <code>aria-keyshortcuts</code>.
          </li>
          <li>
            <strong className="text-ink">Contraste y color:</strong> los tokens de texto y de
            interfaz cumplen las relaciones de contraste exigidas y se revisan con pruebas
            automáticas en las páginas y estados clave, en tema claro y oscuro.
          </li>
          <li>
            <strong className="text-ink">Objetivos táctiles:</strong> los controles interactivos
            tienen un área mínima de 44 × 44 px en la experiencia móvil, incluidas pestañas,
            botones, enlaces y el tirador de comparación.
          </li>
          <li>
            <strong className="text-ink">Reflujo y zoom:</strong> las páginas se adaptan sin
            desplazamiento horizontal entre 320 y 2560 px, y el texto al 200 % sigue siendo legible
            y operable. Las tablas anchas de privacidad son regiones desplazables y enfocables.
          </li>
          <li>
            <strong className="text-ink">Movimiento reducido:</strong> con{" "}
            <code>prefers-reduced-motion</code> se desactivan animaciones, transiciones y
            desplazamiento suave.
          </li>
          <li>
            <strong className="text-ink">Aviso sin JavaScript:</strong> si JavaScript está
            desactivado se muestra un aviso claro de que el editor lo necesita, mientras el
            contenido informativo sigue disponible.
          </li>
        </ul>

        <h2 className="mt-8 text-xl font-semibold text-ink">
          3. Compatibilidad con navegadores y dispositivos
        </h2>
        <p className="mt-2 text-sm text-ink-secondary">
          El objetivo de compatibilidad de Cutly es el siguiente:
        </p>
        <ul className="mt-3 list-disc space-y-2 pl-6 text-sm text-ink-secondary">
          <li>
            <strong className="text-ink">Chrome y Edge:</strong> dos últimas versiones estables en
            escritorio y Chrome en Android.
          </li>
          <li>
            <strong className="text-ink">Firefox:</strong> dos últimas versiones estables en
            escritorio.
          </li>
          <li>
            <strong className="text-ink">Safari:</strong> 16.4 o superior en macOS, e iOS/iPadOS
            Safari 16.4 o superior.
          </li>
          <li>
            <strong className="text-ink">Tamaños de pantalla:</strong> diseño adaptable de 320 a
            2560 px de ancho, con soporte de teclado, táctil y zoom.
          </li>
        </ul>
        <p className="mt-3 text-sm text-ink-secondary">
          La verificación automatizada se ejecuta con Playwright en Chromium, Firefox y WebKit de
          escritorio, además de emulación de Pixel 7 (Android) e iPhone 14 (iOS), con axe-core (WCAG
          2.2 AA), recorridos de teclado, reflujo a 320, 640 y 2560 px, preferencias de movimiento
          reducido y modo sin JavaScript. La emulación no sustituye las pruebas en dispositivos
          físicos.
        </p>

        <h2 className="mt-8 text-xl font-semibold text-ink">4. Limitaciones conocidas</h2>
        <ul className="mt-3 list-disc space-y-2 pl-6 text-sm text-ink-secondary">
          <li>
            <strong className="text-ink">JavaScript obligatorio para editar:</strong> la carga, la
            edición y la exportación ocurren en el navegador. Sin JavaScript solo quedan disponibles
            las páginas informativas y el aviso correspondiente.
          </li>
          <li>
            <strong className="text-ink">Funciones simuladas:</strong> en esta fase beta el recorte
            del sujeto y los fondos generados por IA son simulados; esta declaración cubre la
            interfaz y los flujos disponibles, no la precisión del resultado.
          </li>
          <li>
            <strong className="text-ink">Safari y teclado:</strong> de forma predeterminada Safari
            en macOS puede omitir enlaces al pulsar Tab salvo que se active la navegación completa
            por teclado en el sistema o el navegador. Los enlaces y el enlace de salto siguen siendo
            enfocables y visibles cuando esa opción está activa.
          </li>
          <li>
            <strong className="text-ink">Pruebas manuales pendientes:</strong> no se han realizado
            todavía auditorías completas con lectores de pantalla reales (NVDA, JAWS, VoiceOver,
            TalkBack) ni en dispositivos físicos; las pruebas actuales son automatizadas y de
            emulación entre navegadores.
          </li>
          <li>
            <strong className="text-ink">Límites de exportación:</strong> algunos navegadores
            reducen automáticamente el tamaño de lienzo al exportar imágenes muy grandes; la
            interfaz avisa de la reducción en el estado de descarga.
          </li>
        </ul>

        <h2 className="mt-8 text-xl font-semibold text-ink">5. Evaluación y pruebas</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          Las comprobaciones automáticas incluyen axe-core con las etiquetas WCAG 2.0, 2.1 y 2.2 de
          niveles A y AA, recorridos completos solo con teclado, foco visible, reflujo y zoom,
          objetivos táctiles, movimiento reducido y modo sin JavaScript. Estas pruebas forman parte
          de la integración continua y se ejecutan en cada cambio junto con las pruebas unitarias y
          de extremo a extremo.
        </p>

        <h2 className="mt-8 text-xl font-semibold text-ink">6. Contacto y comentarios</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          Si encuentras una barrera de accesibilidad o necesitas la información en otro formato,
          escríbenos a{" "}
          <a
            className="font-medium text-link underline underline-offset-4"
            href="mailto:privacidad@cutly.app?subject=Accesibilidad"
          >
            privacidad@cutly.app
          </a>{" "}
          indicando «Accesibilidad» en el asunto, la página o paso afectado y, si es posible, tu
          navegador y producto de apoyo. Revisaremos el aviso y responderemos lo antes posible. El
          tratamiento de los datos de contacto se describe en la{" "}
          <Link className="font-medium text-link underline underline-offset-4" href="/privacidad">
            Política de privacidad
          </Link>
          .
        </p>

        <div className="mt-10 flex flex-wrap gap-4">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center font-medium text-link underline underline-offset-4"
          >
            Volver al inicio
          </Link>
          <Link
            href="/privacidad"
            className="inline-flex min-h-11 items-center font-medium text-link underline underline-offset-4"
          >
            Política de privacidad
          </Link>
          <Link
            href="/terminos"
            className="inline-flex min-h-11 items-center font-medium text-link underline underline-offset-4"
          >
            Términos de uso
          </Link>
          <Link
            href="/app"
            className="inline-flex min-h-11 items-center font-medium text-link underline underline-offset-4"
          >
            Abrir la demo
          </Link>
        </div>
      </Container>
    </main>
  );
}
