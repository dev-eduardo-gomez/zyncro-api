# Bitácora de auditoría

La bitácora registra quién hizo qué y cuándo, de forma que **nadie pueda cambiar el pasado sin que se note**. Cada evento guarda el hash del anterior, y por eso forma una cadena: si alguien edita un evento directamente en la base, `GET /audit-events/verification` lo reporta. Hoy solo se audita el registro de pagos (`payment.created`). Issue #22; la bitácora completa del trabajo está en `odd/tasks/issue-22-audit-trail.md`.

## Ruta rápida

1. Registra un pago (`POST /invoices/{invoiceId}/payments`): en la misma transacción se escribe el evento `payment.created`.
2. Consulta la bitácora con un usuario `CHECKER` o `ADMIN`: `GET /audit-events?action=payment.created`.
3. Verifica la cadena: `GET /audit-events/verification` responde `{ "valid": true, "checkedEvents": N, "firstBrokenEvent": null }`.

## Qué garantiza

| Regla | Garantía | Cómo se cumple |
|---|---|---|
| R1 | Solo se agregan eventos (append-only) | Ni la API ni los repositorios exponen edición o borrado de eventos |
| R2 | Alterar un evento rompe la verificación | `hash = SHA-256(prevHash + texto canónico del evento)` |
| R3 | No quedan eventos huérfanos | El evento se escribe con el `tx` de la acción: si la acción hace rollback, el evento también |
| R4 | La cadena es lineal aunque haya escrituras simultáneas | `LOCK TABLE audit_events IN EXCLUSIVE MODE` antes de leer el último hash, más `UNIQUE(prev_hash)` |
| R5 | Solo `CHECKER` y `ADMIN` leen la bitácora | `@Roles(Role.ADMIN, Role.CHECKER)` en la clase `AuditEventsController` |

## Mapa rápido

| Pieza | Ruta |
|---|---|
| Modelo, génesis y tipos de consulta | `src/audit/domain/models/audit-event.ts` |
| Texto canónico, hash y búsqueda del primer evento roto | `src/audit/domain/services/` |
| Port de lectura | `src/audit/domain/ports/audit-event-repository.ts` |
| Escritor (necesita el `tx` de la acción) | `src/audit/infrastructure/persistence/prisma-audit-trail.ts` |
| Lectura (listado y lotes de verificación) | `src/audit/infrastructure/persistence/prisma-audit-event-repository.ts` |
| Casos de uso | `src/audit/application/list-audit-events.use-case.ts`, `verify-audit-chain.use-case.ts` |
| Endpoints | `src/audit/infrastructure/http/audit-events.controller.ts` |
| Evento de pagos | `src/invoices/domain/services/payment-created-audit-event.ts` |
| Tabla | `audit_events`, migración `20261119044743_audit_events` |

## El evento

| Campo | Origen | ¿Entra al hash? |
|---|---|---|
| `sequence` | La base (`BIGSERIAL`), posición en la cadena | No |
| `id` | `randomUUID()` al escribir | Sí |
| `occurredAt` | `Clock.now()` al escribir | Sí |
| `actorId` | `@CurrentUser()` del request | Sí |
| `module`, `action` | El módulo que audita (`invoices`, `payment.created`) | Sí |
| `resourceType`, `resourceId` | El recurso afectado (`Payment`, id del pago) | Sí |
| `details` | `JSONB` libre; para pagos: `invoiceId`, `amount`, `appliedAmount`, `creditAmount` | Sí |
| `prevHash` | `hash` del evento anterior; el primero usa génesis (64 ceros) | Sí |
| `hash` | SHA-256 en hexadecimal | No (es el resultado) |

**Texto canónico:** el mismo evento siempre produce el mismo texto, y por eso el mismo hash. Las llaves van ordenadas en todos los niveles, el dinero va como texto con dos decimales, las fechas en ISO UTC y no hay espacios (`JSON.stringify`). `actorId` no tiene relación con `users`, para que el evento sobreviva a cualquier cambio en esa tabla.

## Escritura: en la transacción de la acción

`PrismaPaymentRepository.register` agrega el evento como **último paso** de la transacción del pago (ver [04 · Persistencia](04-persistencia.md)):

```
BEGIN
  SELECT ... FROM invoices WHERE id = $1 FOR UPDATE
  INSERT payments · UPDATE invoices · UPDATE customers
  PrismaAuditTrail.append(tx, evento)
    LOCK TABLE audit_events IN EXCLUSIVE MODE   ← un escritor a la vez
    SELECT hash ... ORDER BY sequence DESC LIMIT 1   (o génesis)
    id, occurredAt, prevHash → hash → INSERT audit_events
COMMIT
```

- El bloqueo va **antes** de leer el último hash. Sin él, dos pagos simultáneos leerían el mismo hash y la cadena se bifurcaría. `UNIQUE(prev_hash)` es la red de seguridad: si algo saltara el bloqueo, el segundo `INSERT` fallaría y el pago completo haría rollback.
- `append` usa el `tx` que recibe y nunca `PrismaService`. Por otra conexión, el `INSERT` quedaría fuera del rollback y además esperaría el bloqueo que su propia transacción tiene tomado.
- El bloqueo va al final para durar lo menos posible y para que todas las transacciones bloqueen en el mismo orden (filas propias → bitácora).

## Lectura: `GET /audit-events`

Devuelve `{ items, nextCursor }` del evento más nuevo al más antiguo (`sequence` descendente).

| Parámetro | Formato | Notas |
|---|---|---|
| `module`, `action` | Texto no vacío | |
| `actorId` | UUID | |
| `occurredFrom` · `occurredTo` | Fecha y hora RFC 3339 con zona (`Z` o `±hh:mm`), milisegundos opcionales | Incluyen ambos extremos; una fecha sin hora responde 400 |
| `limit` | Entero de 1 a 100 | 20 si no se envía |
| `cursor` | El `nextCursor` de la página anterior | Opaco: base64url de `{ sequence }` |

## Verificación: `GET /audit-events/verification`

`VerifyAuditChainUseCase` recorre la cadena desde génesis en lotes de 500 (`AUDIT_CHAIN_BATCH_SIZE`), sin cargar la tabla completa en memoria:

```
previousHash = génesis · afterSequence = null · checkedEvents = 0
repetir:
  lote = findChainBatch(afterSequence, 500)      ← sequence > afterSequence, ascendente
  lote vacío → { valid: true, checkedEvents, firstBrokenEvent: null }
  roto = findFirstBrokenEvent(lote, previousHash)
  roto → { valid: false, checkedEvents + posición del roto en el lote, firstBrokenEvent: roto }
  checkedEvents += tamaño del lote
  previousHash, afterSequence = hash y sequence del último evento del lote
```

| Caso | `reason` |
|---|---|
| El `prevHash` no coincide con el hash del evento anterior | `PREV_HASH_MISMATCH` |
| El hash recalculado no coincide con el guardado | `HASH_MISMATCH` |
| Las dos cosas a la vez | `PREV_HASH_MISMATCH` (se revisa primero el enlace) |

- Una cadena rota es un hallazgo, no un error de la petición: responde **200** con `valid: false`.
- `checkedEvents` cuenta los eventos revisados, **incluido** el roto.
- El cursor es el `sequence` del último evento, no un conteo: `sequence` tiene huecos cuando una transacción hace rollback.
- Los lotes se leen sin una transacción compartida. Es correcto porque, mientras dura el recorrido, solo pueden aparecer eventos nuevos al final de la cadena.

## Limitaciones conocidas

| Limitación | Consecuencia | Mitigación posible (fuera de #22) |
|---|---|---|
| **Borrar eventos del final** de la cadena | No se detecta: la cadena que queda sigue siendo válida | Publicar o firmar periódicamente el último hash (*anchoring*) |
| **Reescribir la cadena completa** desde el evento alterado, recalculando todos los hashes | No se detecta: la cadena nueva es válida | Firma de eventos con HSM/KMS (fuera de alcance) |
| La verificación recorre **toda** la tabla en una sola petición, sin tope ni timeout | La latencia crece con la bitácora y puede superar el timeout de un proxy | Verificación incremental desde el último punto verificado, o un job asíncrono |
| El bloqueo `EXCLUSIVE` **serializa todos los pagos** | La espera cuenta contra el timeout por defecto de la transacción interactiva de Prisma; no hay `lock_timeout` ni `timeout`/`maxWait` explícitos | Aceptado como riesgo de rendimiento para más adelante |

Fuera de alcance de #22: firma digital con HSM/KMS, exportación de evidencia, retención legal y archivado en frío.

## Cómo se prueba

| Nivel | Archivo | Qué fija |
|---|---|---|
| Unit | `src/audit/domain/services/*.spec.ts` | Texto canónico, hash y precedencia de `PREV_HASH_MISMATCH` |
| Unit | `src/audit/application/verify-audit-chain.use-case.spec.ts` | Lotes, cursor por `sequence`, huecos y corte en el primer evento roto |
| Integración | `test/integration/prisma-audit-trail.int-spec.ts` | Enlace, rollback (R3) y cadena lineal con 5 escritores concurrentes (R4) |
| Integración | `test/integration/prisma-audit-event-repository-*.int-spec.ts` | Filtros, cursor y lotes de verificación |
| e2e | `test/audit-events.e2e-spec.ts`, `test/audit-chain-verification.e2e-spec.ts` | Contrato, roles y detección de un evento alterado en la base |

Los e2e de verificación alteran un evento real y lo restauran en un `finally`. Si el proceso muere entre los dos pasos, la base local queda con la cadena rota. Para repararla, restaura los valores originales de ese evento o recrea la base.
