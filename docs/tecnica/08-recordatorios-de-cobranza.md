# Recordatorios de cobranza

Una **corrida de cobranza** revisa las facturas abiertas, marca como `OVERDUE` las que ya vencieron y envía por correo un recordatorio a las que caen en uno de cinco rangos: 5 y 2 días antes del vencimiento, el mismo día, y 3 y 7 días después. Cada envío queda registrado como evidencia de la gestión de cobro. La corrida se dispara sola cada noche o bajo demanda con `POST /collection-runs`. Issue #8; la bitácora completa del trabajo está en `odd/tasks/issue-8-collection-reminders.md`.

## Ruta rápida

1. Con un usuario `CHECKER` o `ADMIN`: `POST /collection-runs` responde `202` con `{ "id": "..." }`.
2. Consulta la corrida: `GET /collection-runs/{collectionRunId}` hasta que `status` sea `COMPLETED` (o `FAILED`).
3. Abre Mailpit (`http://localhost:8025`) y revisa los correos. Repite los dos pasos: la segunda corrida termina con `remindersQueued: 0` y no llega ningún correo nuevo.

## Qué garantiza

| Regla | Garantía | Cómo se cumple |
|---|---|---|
| R1 | La corrida manual y la nocturna hacen lo mismo | El cron y el controller llaman al mismo `StartCollectionRunUseCase`; solo cambia `trigger` (`SCHEDULED` o `MANUAL`) |
| R2 | El mismo rango de la misma factura se notifica una sola vez | `@@unique([invoiceId, range])` en `reminders`; `record` traduce el `P2002` a `null` y ese recordatorio no se encola |
| R3 | Nunca hay dos corridas a la vez | Columna `running_lock` única: `TRUE` mientras corre y `NULL` al terminar. Un segundo `INSERT` falla con `P2002` → `CollectionRunInProgress` → `409` |
| R4 | `PAID`, `CANCELLED` y `DISPUTED` no reciben recordatorios | `canReceiveReminders`, en la corrida y otra vez justo antes de enviar |
| R5 | Un correo fallido se reintenta y queda visible si se agotan los intentos | Job con 5 intentos, backoff exponencial desde 60 s y `removeOnFail: false` |
| R6 | Cada envío queda registrado | Fila en `reminders` con factura, rango, canal, corrida, `queuedAt` y `sentAt` |
| R7 | Solo `CHECKER` y `ADMIN` disparan o consultan corridas | `@Roles(Role.CHECKER, Role.ADMIN)` en la clase `CollectionRunsController` |

## Mapa rápido

| Pieza | Ruta |
|---|---|
| Modelos (corrida, recordatorio, entrega) | `src/collections/domain/models/` |
| Rangos, elegibilidad, `OVERDUE` y texto del correo | `src/collections/domain/services/` |
| Puertos (repositorios, colas, correo) | `src/collections/domain/ports/` |
| Casos de uso | `src/collections/application/` (`start-`, `process-`, `get-collection-run`, `deliver-reminder`) |
| Endpoints | `src/collections/infrastructure/http/collection-runs.controller.ts` |
| Cron nocturno | `src/collections/infrastructure/schedule/collection-run.scheduler.ts` |
| Colas y workers (BullMQ) | `src/collections/infrastructure/queue/` |
| Correo (SMTP con `nodemailer`) | `src/collections/infrastructure/mail/` |
| Conexión a Redis | `src/shared/infrastructure/queue/` (`QueueModule`, `redis.config.ts`) |
| Tablas | `collection_runs` y `reminders`, migración `20261202164050_collection_runs_and_reminders` |

## El flujo completo

```
quién dispara              adaptador de entrada          caso de uso                    adaptador de salida
cron 07:00 UTC         →  CollectionRunScheduler    →  StartCollectionRunUseCase   →  cola collection-runs
POST /collection-runs  →  CollectionRunsController  →  StartCollectionRunUseCase   →  cola collection-runs
cola collection-runs   →  CollectionRunProcessor    →  ProcessCollectionRunUseCase →  cola reminders
cola reminders         →  ReminderProcessor         →  DeliverReminderUseCase      →  SMTP (Mailpit en local)
GET /collection-runs/… →  CollectionRunsController  →  GetCollectionRunUseCase     →  collection_runs
```

**Iniciar** (`StartCollectionRunUseCase`): guarda la corrida como `RUNNING` (eso toma el candado) y la encola con `jobId` = id de la corrida. Si encolar falla, marca la corrida como `FAILED` (eso suelta el candado) y relanza el error. El cron atrapa `CollectionRunInProgress` y se salta esa noche; el controller no lo atrapa, y el filtro de Problem Details responde `409`.

**Procesar** (`ProcessCollectionRunUseCase`), para cada factura que no está `PAID` ni `CANCELLED`:

```
today = fecha UTC de Clock.now()
¿PAID, CANCELLED o DISPUTED?              → se salta
¿PENDING y dueDate < today?               → markOverdue (UPDATE ... WHERE status = 'PENDING')
                                             si otra operación ya cambió el estado → se salta
rango = reminderRangeFor(dueDate, today)  → T_MINUS_5 · T_MINUS_2 · T_0 · T_PLUS_3 · T_PLUS_7, o ninguno
record(factura, rango, EMAIL)             → null si ese rango ya existe (R2)
enqueue(reminder.id)                      → remindersQueued += 1
al final: complete(invoicesChecked, markedOverdue, remindersQueued)   ← suelta el candado
si algo lanza: fail()                                                 ← suelta el candado y relanza
```

**Entregar** (`DeliverReminderUseCase`): carga el recordatorio con los datos de la factura y del cliente. Si ya tiene `sentAt`, o si la factura dejó de ser elegible (por ejemplo, se pagó entre la corrida y el envío), termina sin enviar. Si no, arma el correo con `buildReminderEmail`, lo envía y guarda `sentAt`.

## Colas

| Cola | Job | `jobId` | Intentos | Por qué |
|---|---|---|---|---|
| `collection-runs` | `process-collection-run` | id de la corrida | 1 | Una corrida fallida queda `FAILED` y el candado se suelta. Reintentarla sola mezclaría su resultado con el de un intento a medias; para volver a correr, se pide otra corrida |
| `reminders` | `deliver-reminder` | id del recordatorio | 5, backoff exponencial desde 60 s | Un servidor de correo caído suele volver; los fallidos quedan en Redis (`removeOnFail: false`) para revisarlos |

Usar el id como `jobId` hace que encolar dos veces lo mismo no cree dos jobs.

## Endpoints

| Método | Ruta | Éxito | Errores propios |
|---|---|---|---|
| POST | `/collection-runs` | `202` con `{ id }` | `409` [`collection-run-in-progress`](../errors.md#collection-run-in-progress), `403` |
| GET | `/collection-runs/{collectionRunId}` | `200` con la corrida | `404`, `403` |

`202` significa "recibido, todavía no termina": la corrida se procesa en el worker. Por eso el `POST` devuelve solo el id, y el cliente consulta el `GET`, que responde `{ id, trigger, status, startedAt, finishedAt, result }`. `finishedAt` y `result` son `null` mientras la corrida está `RUNNING`; `result` trae `invoicesChecked`, `markedOverdue` y `remindersQueued` solo cuando termina `COMPLETED`.

## Configuración

| Variable | Uso | Obligatoria |
|---|---|---|
| `REDIS_HOST`, `REDIS_PORT` | Conexión de BullMQ | Sí: falla al arrancar si falta, está vacía o el puerto no es un entero de 1 a 65535 |
| `SMTP_HOST`, `SMTP_PORT` | Servidor de correo (Mailpit en local) | Sí: mismas reglas |
| `MAIL_FROM` | Remitente de los recordatorios | Sí: falla al arrancar si falta o está vacía |

`ScheduleModule.forRoot()` y `QueueModule` se importan en `AppModule`; `CollectionsModule` registra las dos colas, los workers, el cron y los adaptadores.

## Fechas: todo en UTC

`today` es la fecha UTC del momento de la corrida, y `due_date` es una fecha de calendario sin hora. El cron corre a las 07:00 UTC, que son las 01:00 en Ciudad de México (UTC-6). Ojo con las corridas manuales: después de las 18:00 de Ciudad de México ya es el día siguiente en UTC, así que esa corrida usa los rangos de mañana.

## Limitaciones conocidas

| Limitación | Consecuencia | Mitigación posible (fuera de #8) |
|---|---|---|
| Los rangos son **días exactos** | Si un día no corre ninguna corrida (servidor apagado, Redis caído), los recordatorios de ese día se pierden: al día siguiente la factura ya no cae en ese rango | Elegir el rango pendiente más reciente en lugar de la coincidencia exacta |
| Se guarda el recordatorio y **después** se encola | Si encolar falla, la corrida queda `FAILED`, pero la fila de `reminders` ya existe sin job. Las corridas siguientes la toman como duplicada (R2) y ese recordatorio nunca se envía | Reencolar los recordatorios con `sentAt` nulo, o guardar y encolar con un *outbox* |
| Si el proceso **muere** a mitad de una corrida (no una excepción) | Nadie llama a `fail()`: la corrida puede quedar `RUNNING` con el candado tomado, y todas las corridas siguientes responden `409` | Liberar a mano (`UPDATE collection_runs SET status = 'FAILED', running_lock = NULL, finished_at = now() WHERE id = ...`) o expirar el candado por antigüedad |
| La entrega es **al menos una vez** | Si el correo sale pero falla el `markSent`, el reintento lo envía de nuevo | Aceptado: un correo repetido es mejor que uno perdido |
| `findOpen` carga **todas** las facturas abiertas en memoria | El tiempo y la memoria de la corrida crecen con la cartera | Leer por lotes con cursor, como la verificación de la bitácora |

Fuera de alcance de #8: WhatsApp (#27, V2), elegir clientes o facturas específicas y cambiar los rangos o las plantillas. El texto del correo está fijo en inglés (`build-reminder-email.ts`).

## Cómo se prueba

| Nivel | Archivo | Qué fija |
|---|---|---|
| Unit | `src/collections/domain/services/*.spec.ts` | Rangos, elegibilidad (R4), `OVERDUE` y texto del correo |
| Unit | `src/collections/application/*.spec.ts` | Orquestación de los cuatro casos de uso con fakes: R1, R2, R3, `fail()` al encolar y al procesar |
| Integración | `test/integration/prisma-collection-*-repository.int-spec.ts`, `prisma-reminder-repository.int-spec.ts` | Candado atómico (R3), `markOverdue` condicional, duplicados (R2) y `markSent` |
| Integración | `test/integration/bullmq-*-queue.int-spec.ts` | `jobId`, intentos, backoff y fallidos visibles (R5) contra Redis real |
| Integración | `test/integration/smtp-reminder-mailer.int-spec.ts` | Envío real a Mailpit |
| e2e | `test/collection-runs.e2e-spec.ts` | Contrato, `202`, `409`, `404` y roles (R7); usa una cola falsa para no procesar facturas reales de la base compartida |
| e2e | `test/collections-wiring.e2e-spec.ts` | Que `CollectionsModule` conecte cada puerto con su adaptador, que cada worker escuche su cola y que el cron quede programado |

El test de SMTP necesita que Docker publique el puerto SMTP de Mailpit en la máquina. Si Docker Desktop no lo reenvía, esos tests fallan aunque el código esté bien.
