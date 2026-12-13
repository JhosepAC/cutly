import { cn } from "@/lib/cn";
import { processingStages, type ProcessingStage } from "@/lib/state/machine";

export const stageLabels: Record<ProcessingStage, string> = {
  checking: "Comprobando imagen",
  uploading: "Subiendo la copia",
  removing: "Quitando el fondo",
  refining: "Refinando bordes",
  done: "Listo",
};

export function stageIndex(stage: ProcessingStage): number {
  return processingStages.indexOf(stage);
}

export interface StageListProps {
  readonly current: ProcessingStage;
  readonly className?: string;
}

/** Lista de 5 etapas reales; sin porcentajes inventados. */
export function StageList({ current, className }: StageListProps) {
  const currentIndex = stageIndex(current);

  return (
    <ol className={cn("space-y-2", className)} aria-label="Etapas del recorte">
      {processingStages.map((stage, index) => {
        const isDone = index < currentIndex || current === "done";
        const isCurrent = index === currentIndex && current !== "done";

        return (
          <li
            key={stage}
            aria-current={isCurrent ? "step" : undefined}
            className={cn(
              "flex items-center gap-2 text-sm",
              isDone && "text-ink-secondary",
              isCurrent && "font-semibold text-ink",
              !isDone && !isCurrent && "text-ink-muted",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "flex size-5 items-center justify-center rounded-full border text-[10px] font-bold",
                isDone && "border-success bg-success-bg text-success",
                isCurrent && "border-link text-link",
                !isDone && !isCurrent && "border-line-strong",
              )}
            >
              {isDone ? "✓" : isCurrent ? "●" : ""}
            </span>
            {stageLabels[stage]}
            {isDone ? <span className="sr-only"> (completada)</span> : null}
            {isCurrent ? <span className="sr-only"> (en curso)</span> : null}
          </li>
        );
      })}
    </ol>
  );
}
