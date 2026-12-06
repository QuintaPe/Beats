# ADR-0003 — SQL parametrizado sin ORM y runner de migraciones propio

**Estado:** Aceptada · **Fecha:** 2026-12-06

## Contexto
Requisito: cliente oficial de Turso, migraciones versionadas, protección contra SQL injection, pocas dependencias.
La lógica crítica (reserva de exclusivas) depende de `UPDATE` condicionales y `rowsAffected`.

## Decisión
`@libsql/client` directamente, con repositorios por módulo que solo usan consultas parametrizadas. Migraciones como
archivos `.sql` numerados aplicados por un script propio que registra versión y checksum en `schema_migrations`.

## Alternativas
- Drizzle ORM + drizzle-kit: buen soporte de libSQL y tipado; añade dependencias y una capa de abstracción sobre
  justo las consultas que queremos controlar con precisión. Reconsiderable si el modelo crece mucho.
- Knex: no tiene soporte oficial de libSQL remoto.

## Consecuencias
Control total del SQL y de las transacciones. Los tipos de las filas se escriben a mano (mitigado con funciones
de mapeo por repositorio y pruebas de integración).
