import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/layout/container";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = {
  title: "Privacidad",
  description:
    "Política de privacidad de Cutly: procesamiento en memoria, sin cuentas, sin retención de imágenes, cookies estrictamente necesarias y subprocesadores.",
};

const UPDATED_AT = "28 de diciembre de 2026";

export default function PrivacyPage() {
  return (
    <main id="contenido" tabIndex={-1} className="py-12 outline-none sm:py-16">
      <Container narrow>
        <Badge tone="info">Política de privacidad</Badge>
        <h1 className="mt-4 text-[length:var(--text-h1)] leading-[var(--text-h1-line)] font-semibold tracking-[var(--text-h1-tracking)] text-balance text-ink">
          Qué pasa con tu imagen
        </h1>
        <p className="mt-4 text-lg text-ink-secondary">
          Cutly es una aplicación anónima para quitar el fondo de una imagen y componer uno nuevo.
          No hay cuentas, no hay base de datos para el flujo principal y las imágenes se procesan en
          memoria sin guardarse en almacenamiento permanente. Esta política explica qué datos
          técnicos sí tratamos, durante cuánto tiempo y con quién.
        </p>
        <p className="mt-3 text-xs text-ink-muted">Última actualización: {UPDATED_AT}.</p>

        <ul className="mt-8 space-y-3 rounded-[var(--radius-lg)] border border-line bg-panel p-6 text-sm text-ink-secondary">
          <li className="flex gap-2">
            <span aria-hidden="true" className="text-success">
              ✓
            </span>{" "}
            No pedimos cuenta, correo ni teléfono.
          </li>
          <li className="flex gap-2">
            <span aria-hidden="true" className="text-success">
              ✓
            </span>{" "}
            No usamos tus imágenes para entrenar modelos.
          </li>
          <li className="flex gap-2">
            <span aria-hidden="true" className="text-success">
              ✓
            </span>{" "}
            No enviamos la imagen a proveedores externos sin tu consentimiento explícito.
          </li>
          <li className="flex gap-2">
            <span aria-hidden="true" className="text-success">
              ✓
            </span>{" "}
            Los logs no contienen la imagen, el nombre del archivo, la IP ni tokens.
          </li>
        </ul>

        <h2 className="mt-10 text-xl font-semibold text-ink">1. Responsable y contacto</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          El responsable del tratamiento es el titular del proyecto Cutly. Para ejercer tus derechos
          o hacer cualquier consulta sobre privacidad puedes escribir a{" "}
          <a
            className="font-medium text-link underline underline-offset-4"
            href="mailto:privacidad@cutly.app"
          >
            privacidad@cutly.app
          </a>
          . No solicitamos datos identificativos para usar el servicio, por lo que en la práctica
          solo podemos asociar una solicitud a datos técnicos si nos facilitas la información
          necesaria (por ejemplo, la fecha y hora aproximadas de una petición).
        </p>

        <h2 className="mt-8 text-xl font-semibold text-ink">2. Qué datos tratamos y para qué</h2>
        <div
          role="region"
          aria-label="Tabla de datos tratados, finalidad y conservación"
          tabIndex={0}
          className="mt-3 overflow-x-auto rounded-[var(--radius-sm)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
        >
          <table className="w-full min-w-[36rem] border-collapse text-left text-sm text-ink-secondary">
            <thead>
              <tr className="border-b border-line text-ink">
                <th className="py-2 pr-4 font-semibold">Dato</th>
                <th className="py-2 pr-4 font-semibold">Finalidad</th>
                <th className="py-2 font-semibold">Base jurídica y conservación</th>
              </tr>
            </thead>
            <tbody className="align-top">
              <tr className="border-b border-line">
                <td className="py-3 pr-4">Imagen que subes</td>
                <td className="py-3 pr-4">
                  Validarla, separar el sujeto con IA y devolverte el recorte. Si activas fondos
                  generados por IA, tu prompt se modera localmente y solo se procesa la imagen
                  necesaria para generar el fondo.
                </td>
                <td className="py-3">
                  Ejecución del servicio que solicitas. Se mantiene únicamente en memoria durante la
                  petición y se descarta al terminar. No se escribe en disco ni en base de datos, no
                  se conserva tras la respuesta y no se usa para entrenar modelos.
                </td>
              </tr>
              <tr className="border-b border-line">
                <td className="py-3 pr-4">IP y sesión anónima</td>
                <td className="py-3 pr-4">
                  Aplicar límites de uso y prevención de abuso (por ejemplo, 10 peticiones por hora
                  y sesión), y proteger los formularios frente a CSRF.
                </td>
                <td className="py-3">
                  Interés legítimo en proteger el servicio. La IP se transforma con HMAC-SHA256 con
                  una sal secreta antes de usarla como clave en memoria; nunca se guarda en claro.
                  El contador es aproximado y se reinicia con las ventanas de límite.
                </td>
              </tr>
              <tr className="border-b border-line">
                <td className="py-3 pr-4">Logs técnicos y métricas</td>
                <td className="py-3 pr-4">
                  Diagnosticar errores, medir latencia y detectar abuso de forma agregada.
                </td>
                <td className="py-3">
                  Interés legítimo en la seguridad y operación. Solo incluyen identificador de
                  petición, estado, duración, código de error y contadores de rate limit; nunca
                  imagen, nombre de archivo, IP ni tokens. Retención máxima de 30 días en la
                  plataforma de despliegue; las métricas agregadas no identifican personas.
                </td>
              </tr>
              <tr>
                <td className="py-3 pr-4">Preferencia de tema</td>
                <td className="py-3 pr-4">Recordar si prefieres modo claro u oscuro.</td>
                <td className="py-3">
                  Consentimiento implícito en el uso del ajuste. Se guarda solo en el almacenamiento
                  local de tu navegador y puedes borrarlo cuando quieras.
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <h2 className="mt-8 text-xl font-semibold text-ink">
          3. Inteligencia artificial y proveedores
        </h2>
        <p className="mt-2 text-sm text-ink-secondary">
          El recorte de fondo se ejecuta en nuestro servicio de inferencia propio con el modelo
          abierto <code>isnet-general-use</code> (licencia Apache-2.0) verificado por huella
          SHA-256. El procesamiento es local-first: la imagen viaja del navegador a nuestro BFF y de
          ahí al servicio de inferencia, ambos bajo nuestro control, sin enviarse a terceros. La
          imagen nunca se usa para entrenar ni ajustar modelos.
        </p>
        <p className="mt-2 text-sm text-ink-secondary">
          Los fondos generados por IA están desactivados por defecto mediante el feature flag{" "}
          <code>FEATURE_AI_BACKGROUNDS</code>. Si en el futuro se habilita un proveedor externo de
          IA, se mostrará un aviso específico y se pedirá tu consentimiento explícito antes de
          enviar cualquier dato; además se firmará el correspondiente acuerdo de encargo de
          tratamiento (DPA) y se actualizará esta política con el proveedor y el país de destino.
        </p>

        <h2 id="cookies" className="mt-8 text-xl font-semibold text-ink">
          4. Cookies y almacenamiento local
        </h2>
        <p className="mt-2 text-sm text-ink-secondary">
          No usamos cookies de analítica, publicidad, píxeles de seguimiento ni scripts de terceros.
          Solo establecemos cookies técnicas estrictamente necesarias para que el BFF funcione y
          puedas enviar peticiones de forma segura:
        </p>
        <div
          role="region"
          aria-label="Tabla de cookies y almacenamiento local"
          tabIndex={0}
          className="mt-3 overflow-x-auto rounded-[var(--radius-sm)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
        >
          <table className="w-full min-w-[32rem] border-collapse text-left text-sm text-ink-secondary">
            <thead>
              <tr className="border-b border-line text-ink">
                <th className="py-2 pr-4 font-semibold">Nombre</th>
                <th className="py-2 pr-4 font-semibold">Finalidad</th>
                <th className="py-2 font-semibold">Duración y atributos</th>
              </tr>
            </thead>
            <tbody className="align-top">
              <tr className="border-b border-line">
                <td className="py-3 pr-4">
                  <code>cutly_sid</code>
                </td>
                <td className="py-3 pr-4">Sesión anónima firmada para cuotas y CSRF.</td>
                <td className="py-3">
                  24 horas; <code>HttpOnly</code>, <code>SameSite=Lax</code> y <code>Secure</code>{" "}
                  en HTTPS.
                </td>
              </tr>
              <tr className="border-b border-line">
                <td className="py-3 pr-4">
                  <code>cutly_csrf</code>
                </td>
                <td className="py-3 pr-4">
                  Token aleatorio de doble envío contra CSRF en peticiones POST.
                </td>
                <td className="py-3">
                  24 horas; <code>SameSite=Lax</code>, legible por la aplicación para enviar la
                  cabecera <code>X-CSRF-Token</code>.
                </td>
              </tr>
              <tr>
                <td className="py-3 pr-4">
                  <code>cutly-theme</code> (localStorage)
                </td>
                <td className="py-3 pr-4">Preferencia visual claro/oscuro.</td>
                <td className="py-3">Persiste hasta que borres los datos del sitio.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-sm text-ink-secondary">
          La analítica de producto es una cola local en memoria con una lista cerrada de eventos y
          propiedades sin datos personales; no se envía a terceros ni se persiste en cookies. Los
          navegadores no envían la cookie de sesión a dominios externos.
        </p>

        <h2 className="mt-8 text-xl font-semibold text-ink">5. Subprocesadores</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          Para prestar el servicio podemos apoyarnos en los siguientes encargados del tratamiento,
          con acceso limitado y contratos de protección de datos (DPA) cuando corresponda:
        </p>
        <ul className="mt-3 list-disc space-y-2 pl-6 text-sm text-ink-secondary">
          <li>
            <strong className="text-ink">Vercel Inc.</strong> — alojamiento de la aplicación web y
            del BFF en su plataforma.
          </li>
          <li>
            <strong className="text-ink">Fly.io, Inc.</strong> — ejecución del servicio de
            inferencia propio en contenedores aislados, sin persistencia de imágenes.
          </li>
          <li>
            <strong className="text-ink">Cloudflare, Inc.</strong> — DNS, CDN y, cuando se active,
            WAF y filtrado perimetral. No inspecciona el contenido de las imágenes más allá del
            tráfico cifrado.
          </li>
        </ul>
        <p className="mt-2 text-sm text-ink-secondary">
          No vendemos datos personales ni los compartimos con terceros con fines publicitarios. Si
          se incorpora un proveedor externo de IA, se añadirá a esta lista y solo se usará con tu
          consentimiento explícito. Las transferencias internacionales se amparan en las cláusulas
          contractuales tipo de la Comisión Europea u otro mecanismo válido.
        </p>

        <h2 className="mt-8 text-xl font-semibold text-ink">6. Retención</h2>
        <ul className="mt-3 list-disc space-y-2 pl-6 text-sm text-ink-secondary">
          <li>
            <strong className="text-ink">Imágenes:</strong> solo en memoria durante la petición;
            eliminadas al enviar la respuesta o al cancelar. No hay almacenamiento persistente ni
            copias de seguridad de imágenes.
          </li>
          <li>
            <strong className="text-ink">Contadores de abuso:</strong> ventanas deslizantes en
            memoria (hora y día) con claves hasheadas; se reinician al caducar la ventana o al
            reiniciar la instancia y no se comparten entre instancias.
          </li>
          <li>
            <strong className="text-ink">Logs técnicos:</strong> máximo 30 días en la plataforma de
            despliegue, sin imagen ni PII. Las métricas agregadas no contienen identificadores
            personales.
          </li>
          <li>
            <strong className="text-ink">Cookies:</strong> hasta 24 horas o hasta que las borres en
            tu navegador.
          </li>
        </ul>

        <h2 className="mt-8 text-xl font-semibold text-ink">7. Tus derechos</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          Si resides en el Espacio Económico Europeo o en una jurisdicción con normativa similar,
          puedes ejercer los derechos de acceso, rectificación, supresión, oposición, limitación del
          tratamiento y portabilidad, así como retirar cualquier consentimiento prestado,
          escribiendo a{" "}
          <a
            className="font-medium text-link underline underline-offset-4"
            href="mailto:privacidad@cutly.app"
          >
            privacidad@cutly.app
          </a>
          . También puedes reclamar ante tu autoridad de protección de datos (en España, la Agencia
          Española de Protección de Datos,{" "}
          <a
            className="font-medium text-link underline underline-offset-4"
            href="https://www.aepd.es"
            rel="noreferrer noopener"
            target="_blank"
          >
            www.aepd.es
          </a>
          ). Como no conservamos imágenes ni cuentas, es posible que no podamos localizar datos
          asociados a ti.
        </p>

        <h2 className="mt-8 text-xl font-semibold text-ink">8. Seguridad</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          Aplicamos HTTPS con HSTS, CSP con nonce por petición, cabeceras de seguridad (nosniff,
          Referrer-Policy, Permissions-Policy, frame-ancestors), validación estricta de archivos
          (magic bytes, contenedor completo, rechazo de polyglots y bombas de descompresión),
          límites de tamaño y píxeles, rate limiting y bloqueo progresivo ante abuso, contenedores
          sin privilegios y con sistema de archivos de solo lectura, y escaneos de dependencias,
          secretos e imágenes en CI. Ninguna medida es infalible, pero no almacenar imágenes reduce
          drásticamente el impacto de una brecha.
        </p>

        <h2 className="mt-8 text-xl font-semibold text-ink">9. Menores y cambios</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          Cutly no está dirigido a menores de 14 años ni solicita conscientemente sus datos. Si
          cambiamos esta política, publicaremos la nueva versión en esta página con su fecha de
          actualización; los cambios sustanciales se anunciarán antes de aplicarse cuando sea
          posible. El uso del servicio se rige también por nuestros{" "}
          <Link className="font-medium text-link underline underline-offset-4" href="/terminos">
            Términos de uso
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
