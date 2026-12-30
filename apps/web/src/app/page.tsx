import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/layout/container";
import { DemoPortrait } from "@/components/marketing/demo-portrait";
import { HeroUpload } from "@/components/marketing/hero-upload";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = {
  title: "Cutly — Quita el fondo. Elige el contexto.",
  description:
    "Sube una foto, separa el sujeto con IA y compón el fondo que necesitas. Sin registro y sin almacenar tu imagen.",
};

const steps = [
  {
    number: "01",
    title: "Sube",
    body: "Arrastra, elige o pega una imagen de hasta 15 MB. Verás una preview antes de procesar.",
  },
  {
    number: "02",
    title: "Recorta",
    body: "La IA separará el sujeto y refinará los bordes. Esta entrega ya valida, orienta y prepara la imagen; el recorte real llega en la siguiente fase.",
  },
  {
    number: "03",
    title: "Compón",
    body: "Color, degradado, biblioteca o una imagen propia. Ajusta el encuadre y descarga.",
  },
] as const;

const contexts = [
  {
    name: "Estudio lima",
    description: "Color sólido de marca, ideal para piezas con energía.",
    className: "bg-[#c6f24e] text-[#0b0f14]",
  },
  {
    name: "Degradado arena",
    description: "Dos o tres stops, ángulo ajustable y resultado en vivo.",
    className: "bg-[linear-gradient(135deg,#f5d0a9,#e8b98a)] text-[#0b0f14]",
  },
  {
    name: "Papel editorial",
    description: "Fondos curados con licencia y atribución visibles.",
    className: "bg-[#e8e4d8] text-[#0b0f14]",
  },
] as const;

const faqs = [
  {
    question: "¿Qué formatos acepta?",
    answer:
      "JPG, PNG y WebP de hasta 15 MB y 20 MP. Si tu archivo es SVG, GIF animado o HEIC, conviértelo antes de subirlo.",
  },
  {
    question: "¿Necesito crear una cuenta?",
    answer:
      "No. Cutly no pide registro, correo ni datos personales para recortar y descargar una imagen.",
  },
  {
    question: "¿Qué pasa con mi imagen?",
    answer:
      "Se procesa en memoria y se descarta al terminar. El original permanece en tu navegador para la composición y la descarga.",
  },
  {
    question: "¿Puedo usar el resultado comercialmente?",
    answer:
      "Sí, el resultado es tuyo. Los fondos de la biblioteca incluyen su licencia y atribución; revísalas antes de publicar.",
  },
] as const;

export default function HomePage() {
  return (
    <main id="contenido" tabIndex={-1}>
      <section className="relative overflow-hidden py-14 sm:py-20">
        <Container className="grid items-center gap-12 lg:grid-cols-[1.05fr_0.95fr]">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <Badge tone="brand">Recorte con IA · sin cuenta</Badge>
              <Badge tone="info">F06 · carga y validación reales</Badge>
            </div>
            <h1 className="mt-5 max-w-2xl text-[length:var(--text-display)] leading-[var(--text-display-line)] font-semibold tracking-[var(--text-display-tracking)] text-balance text-ink">
              Quita el fondo. <span className="text-link">Elige el contexto.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-pretty text-ink-secondary">
              Sube una foto, deja que la IA separe el sujeto y compón el fondo que necesitas. Sin
              registro, sin correo y sin guardar tu imagen.
            </p>
            <div className="mt-8">
              <HeroUpload />
            </div>
            <p className="mt-4 flex items-start gap-2 text-sm text-ink-secondary">
              <span aria-hidden="true">🔒</span>
              <span>
                <strong className="text-ink">Tu imagen se procesa en memoria.</strong> No la
                almacenamos ni la usamos para entrenar.
              </span>
            </p>
            <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-secondary">
              <li>Sin cuenta</li>
              <li aria-hidden="true">·</li>
              <li>Hasta 20 MP</li>
              <li aria-hidden="true">·</li>
              <li>PNG con transparencia</li>
            </ul>
          </div>

          <figure className="mx-auto w-full max-w-md">
            <div className="grid grid-cols-2 overflow-hidden rounded-[var(--radius-xl)] border border-line bg-panel shadow-[var(--shadow-lg)]">
              <div className="relative">
                <span className="absolute top-3 left-3 z-10 rounded-full bg-canvas/85 px-2 py-1 text-[11px] font-bold tracking-wide uppercase">
                  Antes
                </span>
                <DemoPortrait className="h-full w-full" />
              </div>
              <div className="relative bg-[repeating-conic-gradient(var(--color-checker-a)_0_25%,var(--color-checker-b)_0_50%)] bg-[length:24px_24px]">
                <span className="absolute top-3 left-3 z-10 rounded-full bg-canvas/85 px-2 py-1 text-[11px] font-bold tracking-wide uppercase">
                  Después
                </span>
                <div className="flex h-full items-end justify-center pb-8">
                  <div className="h-[72%] w-[58%] rounded-t-[45%] bg-[var(--color-text)]" />
                </div>
              </div>
            </div>
            <figcaption className="mt-3 text-center text-xs text-ink-muted">
              Ejemplo ilustrativo con mocks. La fotografía final se define más adelante.
            </figcaption>
          </figure>
        </Container>
      </section>

      <div className="border-y border-line bg-subtle">
        <Container className="grid gap-4 py-5 text-sm text-ink-secondary sm:grid-cols-3">
          <p>
            <strong className="text-ink">01</strong> Sin registro
          </p>
          <p>
            <strong className="text-ink">02</strong> Sin almacenamiento
          </p>
          <p>
            <strong className="text-ink">03</strong> Exporta PNG o JPG
          </p>
        </Container>
      </div>

      <section id="como-funciona" className="py-14 sm:py-20">
        <Container>
          <p className="text-xs font-semibold tracking-[0.12em] text-link uppercase">Tres pasos</p>
          <h2 className="mt-2 max-w-2xl text-[length:var(--text-h2)] leading-[var(--text-h2-line)] font-semibold tracking-[var(--text-h2-tracking)] text-balance text-ink">
            Del archivo al resultado, sin rodeos.
          </h2>
          <p className="mt-3 max-w-2xl text-ink-secondary">
            La misma imagen, tres decisiones. Nada de menús que no necesitas.
          </p>
          <ol className="mt-10 grid gap-6 md:grid-cols-3">
            {steps.map((step) => (
              <li
                key={step.number}
                className="rounded-[var(--radius-lg)] border border-line bg-panel p-6"
              >
                <span className="text-sm font-bold text-link">{step.number}</span>
                <h3 className="mt-3 text-xl font-semibold text-ink">{step.title}</h3>
                <p className="mt-2 text-sm text-ink-secondary">{step.body}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      <section className="border-y border-line bg-subtle py-14 sm:py-20">
        <Container>
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.12em] text-link uppercase">Contextos</p>
            <h2 className="mt-2 text-[length:var(--text-h2)] leading-[var(--text-h2-line)] font-semibold tracking-[var(--text-h2-tracking)] text-balance text-ink">
              El fondo cambia. El sujeto se queda.
            </h2>
            <p className="mt-3 text-ink-secondary">
              Compara el resultado sobre tres fondos sin volver a procesar la imagen.
            </p>
          </div>
          <ul className="mt-10 grid gap-5 md:grid-cols-3">
            {contexts.map((context) => (
              <li
                key={context.name}
                className={`flex min-h-44 flex-col justify-end rounded-[var(--radius-lg)] border border-line p-6 ${context.className}`}
              >
                <p className="text-lg font-semibold">{context.name}</p>
                <p className="mt-1 text-sm opacity-80">{context.description}</p>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <section className="py-14 sm:py-20">
        <Container className="grid gap-10 lg:grid-cols-2">
          <div>
            <p className="text-xs font-semibold tracking-[0.12em] text-link uppercase">
              Privacidad por diseño
            </p>
            <h2 className="mt-2 text-[length:var(--text-h2)] leading-[var(--text-h2-line)] font-semibold tracking-[var(--text-h2-tracking)] text-balance text-ink">
              Tu imagen no se queda aquí.
            </h2>
            <p className="mt-3 text-ink-secondary">
              Procesamos la imagen en memoria para quitar el fondo. No la almacenamos, no la usamos
              para entrenar y no la enviamos a terceros sin tu permiso.
            </p>
            <Link
              href="/privacidad"
              className="mt-4 inline-flex min-h-11 items-center font-medium text-link underline underline-offset-4"
            >
              Leer el aviso de privacidad
            </Link>
          </div>
          <ul className="grid gap-3 self-center rounded-[var(--radius-lg)] border border-line bg-panel p-6 text-sm">
            <li className="flex gap-2">
              <span aria-hidden="true" className="text-success">
                ✓
              </span>{" "}
              Sin cuenta ni correo
            </li>
            <li className="flex gap-2">
              <span aria-hidden="true" className="text-success">
                ✓
              </span>{" "}
              Sin tracking invasivo
            </li>
            <li className="flex gap-2">
              <span aria-hidden="true" className="text-success">
                ✓
              </span>{" "}
              Sin retención por defecto
            </li>
          </ul>
        </Container>
      </section>

      <section className="border-y border-line bg-subtle py-14 sm:py-20">
        <Container className="max-w-3xl">
          <p className="text-xs font-semibold tracking-[0.12em] text-link uppercase">
            Preguntas frecuentes
          </p>
          <h2 className="mt-2 text-[length:var(--text-h2)] leading-[var(--text-h2-line)] font-semibold tracking-[var(--text-h2-tracking)] text-ink">
            Antes de subir tu primera imagen
          </h2>
          <div className="mt-8 space-y-3">
            {faqs.map((faq) => (
              <details
                key={faq.question}
                className="group rounded-[var(--radius-md)] border border-line bg-panel p-4 open:border-line-strong"
              >
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 font-semibold text-ink">
                  {faq.question}
                  <span aria-hidden="true" className="text-link group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-2 text-sm text-ink-secondary">{faq.answer}</p>
              </details>
            ))}
          </div>
        </Container>
      </section>

      <section className="py-14 sm:py-20">
        <Container className="rounded-[var(--radius-xl)] border border-line bg-panel p-8 text-center sm:p-12">
          <p className="text-xs font-semibold tracking-[0.12em] text-link uppercase">
            Listo cuando tú
          </p>
          <h2 className="mx-auto mt-2 max-w-2xl text-[length:var(--text-h2)] leading-[var(--text-h2-line)] font-semibold tracking-[var(--text-h2-tracking)] text-balance text-ink">
            Una imagen. Un recorte. El fondo que elijas.
          </h2>
          <div className="mt-6 flex justify-center">
            <Link
              href="/app"
              className="inline-flex min-h-13 items-center rounded-[var(--radius-md)] bg-brand px-7 text-base font-semibold text-brand-ink hover:bg-brand-hover"
            >
              Subir imagen
            </Link>
          </div>
          <p className="mt-3 text-sm text-ink-muted">JPG, PNG o WebP · hasta 15 MB · sin cuenta</p>
        </Container>
      </section>
    </main>
  );
}
