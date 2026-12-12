## Qué cambia

<!-- Describe el cambio y el porqué. -->

## Fase / alcance

- Fase: <!-- F03, F04... -->
- Alcance: <!-- tooling, web, ia, contratos, docs -->

## Tipo de cambio

- [ ] `feat`
- [ ] `fix`
- [ ] `docs`
- [ ] `refactor`
- [ ] `test`
- [ ] `build` / `ci`
- [ ] `chore`

## Checklist

- [ ] `pnpm lint`, `pnpm typecheck` y `pnpm test` pasan.
- [ ] `pnpm ai:lint`, `pnpm ai:typecheck` y `pnpm ai:test` pasan (si aplica).
- [ ] Los contratos OpenAPI siguen siendo válidos (`pnpm validate:openapi`).
- [ ] No se añaden secretos, credenciales ni artefactos generados.
- [ ] No se implementa funcionalidad fuera del alcance de la fase.
- [ ] `ROADMAP.md` y la documentación relevante están actualizados.
- [ ] El cambio respeta Conventional Commits y Trunk Based Development.
