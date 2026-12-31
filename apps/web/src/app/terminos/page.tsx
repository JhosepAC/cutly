import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/layout/container";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = {
  title: "Términos de uso",
  description:
    "Términos de uso de Cutly: servicio anónimo, uso aceptable, límites y cuotas, contenido del usuario, IA y privacidad.",
};

const UPDATED_AT = "28 de diciembre de 2026";

export default function TermsPage() {
  return (
    <main id="contenido" tabIndex={-1} className="py-12 outline-none sm:py-16">
      <Container narrow>
        <Badge tone="info">Términos de uso</Badge>
        <h1 className="mt-4 text-[length:var(--text-h1)] leading-[var(--text-h1-line)] font-semibold tracking-[var(--text-h1-tracking)] text-balance text-ink">
          Condiciones para usar Cutly
        </h1>
        <p className="mt-4 text-lg text-ink-secondary">
          Cutly es una herramienta gratuita y anónima para quitar el fondo de una imagen y componer
          uno nuevo en tu navegador. Al usar el servicio aceptas estas condiciones. Si no estás de
          acuerdo, no utilices la aplicación.
        </p>
        <p className="mt-3 text-xs text-ink-muted">Última actualización: {UPDATED_AT}.</p>

        <h2 className="mt-10 text-xl font-semibold text-ink">1. Descripción del servicio</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          Cutly permite subir una imagen, validarla, separar el sujeto con un modelo de inteligencia
          artificial, editar un fondo y exportar el resultado. El servicio se ofrece en fase beta,
          sin garantía de disponibilidad continua y sujeto a cambios. La composición y la
          exportación se realizan de forma local en tu navegador; el recorte se procesa en nuestra
          infraestructura sin almacenar la imagen.
        </p>

        <h2 className="mt-8 text-xl font-semibold text-ink">2. Uso aceptable</h2>
        <p className="mt-2 text-sm text-ink-secondary">Te comprometes a no:</p>
        <ul className="mt-3 list-disc space-y-2 pl-6 text-sm text-ink-secondary">
          <li>
            Subir contenido ilegal, abusivo, difamatorio, violento, sexualmente explícito o que
            infrinja derechos de terceros.
          </li>
          <li>
            Usar la aplicación para suplantar identidad, acosar, crear <em>deepfakes</em> engañosos
            o vulnerar la intimidad de otras personas.
          </li>
          <li>
            Intentar eludir límites, cuotas, medidas antiabuso o controles de seguridad, o atacar la
            infraestructura, otros usuarios o servicios de terceros.
          </li>
          <li>
            Enviar archivos maliciosos, polyglots, bombas de descompresión o contenido diseñado para
            agotar recursos.
          </li>
          <li>Automatizar o revender el servicio sin autorización expresa.</li>
        </ul>
        <p className="mt-2 text-sm text-ink-secondary">
          Podemos bloquear peticiones o retirar el acceso ante abuso, sin previo aviso y sin que
          ello genere derecho a compensación.
        </p>

        <h2 className="mt-8 text-xl font-semibold text-ink">3. Límites y cuotas</h2>
        <ul className="mt-3 list-disc space-y-2 pl-6 text-sm text-ink-secondary">
          <li>
            Tamaño máximo de archivo: 4 MiB por imagen; dimensiones y píxeles acotados para evitar
            agotamiento de memoria.
          </li>
          <li>
            Límites de uso por sesión anónima e IP (por ejemplo, 10 peticiones por hora y 30 al día
            por sesión, y 30 por hora y 100 al día por IP) y bloqueo progresivo ante reiteración de
            abuso.
          </li>
          <li>
            Los fondos generados por IA están desactivados por defecto y, cuando se habilitan,
            tienen su propio presupuesto y límites.
          </li>
          <li>
            Los límites son aproximados y pueden ajustarse para proteger el servicio. La sesión es
            anónima y no permite recuperar datos asociados.
          </li>
        </ul>

        <h2 className="mt-8 text-xl font-semibold text-ink">4. Tu contenido</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          Conservas todos los derechos sobre las imágenes que subas y sobre los resultados que
          exportes. Al usar el servicio nos concedes únicamente la licencia técnica, limitada a la
          duración de la petición, necesaria para procesar tu imagen y devolverte el resultado. No
          adquirimos la propiedad de tus imágenes, no las usamos para entrenar modelos, no las
          publicamos y no las compartimos con terceros, salvo el proveedor externo que tú consientas
          expresamente cuando exista esa opción. Eres responsable de tener los derechos necesarios
          sobre el contenido que subes.
        </p>

        <h2 className="mt-8 text-xl font-semibold text-ink">5. Inteligencia artificial</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          El recorte se realiza con el modelo abierto <code>isnet-general-use</code> (Apache-2.0) en
          nuestro servicio de inferencia propio. Los fondos generados por IA, si se activan, usan
          por defecto un proveedor local determinista; si en el futuro se habilita un proveedor
          externo, se mostrará un aviso y se pedirá tu consentimiento explícito antes de enviar
          cualquier dato. Los resultados de IA pueden contener errores o artefactos: revísalos antes
          de usarlos y no los presentes como grabaciones o hechos reales cuando no lo sean.
        </p>

        <h2 className="mt-8 text-xl font-semibold text-ink">6. Privacidad</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          El tratamiento de datos técnicos, cookies estrictamente necesarias, retención y
          subprocesadores se explica en la{" "}
          <Link className="font-medium text-link underline underline-offset-4" href="/privacidad">
            Política de privacidad
          </Link>
          , que forma parte de estas condiciones. No hay cuentas ni base de datos para el flujo
          principal y las imágenes no se persisten.
        </p>

        <h2 className="mt-8 text-xl font-semibold text-ink">
          7. Propiedad intelectual del servicio
        </h2>
        <p className="mt-2 text-sm text-ink-secondary">
          El nombre Cutly, su interfaz, su código y sus recursos propios pertenecen a sus titulares
          o se usan con licencia. No puedes copiar, modificar, descompilar ni redistribuir el
          servicio salvo que una licencia aplicable lo permita. Los modelos de IA y la biblioteca de
          fondos conservan sus propias licencias y atribuciones.
        </p>

        <h2 className="mt-8 text-xl font-semibold text-ink">8. Disponibilidad y cambios</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          El servicio se presta «tal cual» y «según disponibilidad». Podemos suspenderlo,
          modificarlo o retirarlo total o parcialmente por mantenimiento, seguridad o decisión de
          producto. Cuando sea posible anunciaremos los cambios sustanciales en esta página. No
          garantizamos que el servicio esté libre de errores ni que conserve resultados que no hayas
          descargado: exporta y guarda tus imágenes.
        </p>

        <h2 className="mt-8 text-xl font-semibold text-ink">9. Responsabilidad</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          En la medida permitida por la ley, Cutly no responde de daños indirectos, pérdida de datos
          o perjuicios derivados del uso de la aplicación, de contenido generado con ella o de la
          indisponibilidad del servicio. Nada en estas condiciones excluye responsabilidades que no
          puedan limitarse legalmente, en particular frente a consumidores.
        </p>

        <h2 className="mt-8 text-xl font-semibold text-ink">10. Ley aplicable y contacto</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          Estas condiciones se rigen por la legislación española, sin perjuicio de los derechos
          imperativos que te correspondan como consumidor. Para cualquier consulta sobre estas
          condiciones puedes escribir a{" "}
          <a
            className="font-medium text-link underline underline-offset-4"
            href="mailto:privacidad@cutly.app"
          >
            privacidad@cutly.app
          </a>
          . Si cambiamos los términos, publicaremos la nueva versión con su fecha de actualización.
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
