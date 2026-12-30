# Seguridad, privacidad y límites · plan Spark

## Reglas y modelo de confianza

El navegador y todo payload son no confiables. Las reglas RTDB son la autoridad. Los perfiles operativos se validan por `users/{uid}.active` y `role`; no dependen de claims personalizados.

| Recurso | Turista anónimo vigente | Guía asignado | Staff asignado | Admin |
|---|---:|---:|---:|---:|
| Propio tour/ubicación | Solo su tour activo | Sus tours | Sus tours | Todos |
| GPS | No escribe | Solo tour activo asignado | No | No necesario |
| Código temporal | No lo lee directamente; solo índice indexado por código | Su tour | No | Todos |
| SOS crear | Solo propio, primera escritura | No | No | No |
| SOS leer | Solo propios de su tour | Sus tours | Sus tours | Todos |
| SOS actualizar | No | Confirmar recepción | Asumir / resolver si responsable | Asignar / asumir / resolver / cancelar |
| Chat | Su tour activo | Sus tours activos | Sus tours activos | Sí |
| Usuarios/asignaciones | No | No | No | Gestiona perfiles y asignaciones |

## Controles implementados

- Sesión turista: UID anónimo de Firebase, `accessCode` de seis dígitos, tour activo, código activo/vigente, vencimiento máximo 8 h y ≤fin+30 min. No se acepta una sesión sin código verificado.
- Código: seis dígitos CSPRNG, rotación cada 15 min o al terminar, índice `tourCodes` no listable (`tourCodes` raíz no legible; solo ruta exacta autenticada).
- Finalizar/cancelar: solo admin, revoca participantes y sesiones, limpia código, impide nuevas uniones, apaga guía.
- GPS: solo guía correcto de tour activo; identidad, rango lat/lng, precisión, estado/conexión y timestamps de servidor; permite desfase de reloj de dispositivo de hasta 60 s.
- SOS cliente: solo anónimo con sesión no revocada, tour coincidente, `sessionUid=auth.uid`, `touristName` igual al nombre de sesión, estado pending, sin responsable, posición coherente, mensaje ≤280, timestamp de servidor y antigüedad ≤24 h.
- SOS actualización: solo perfil operativo autorizado del tour, nunca cambia campos originales, transiciones por rol, timestamps monotónicos.
- Chat: remitente, rol y nombre deben coincidir con perfil/sesión; tour activo; texto 1–500; timestamp servidor.
- Usuarios/asignaciones/tours: escritura cliente únicamente admin activo. Staff/guía no escalan rol.
- Auditoría: solo perfiles operativos crean su propio log; solo admin lee.
- Salida turista: solo puede borrar su propia sesión/participante; no puede editar revoked ni extender expiry.

## Diferencia respecto a un backend pago

En Spark no existe Admin SDK confiable en servidor. Por ello:

- La lógica de transición se ejecuta en la PWA y se respalda con reglas; no hay validación server-side personalizada fuera de RTDB Rules.
- Desactivar un perfil impide inmediatamente leer/escribir por reglas, aunque la cuenta Auth siga existiendo; no se revocan refresh tokens desde servidor.
- El readiness ante fuerza bruta de códigos es menor que con Functions + rate limiting. Mitigaciones: código rotativo corto, solo tour activo, sesión temporal, aislamiento, índice no enumerable y recomendación de App Check.
- La cuenta admin se creó directamente con Identity Toolkit Admin API y contraseña temporal. Cámbiala desde Firebase Authentication.
- Para escala grande o múltiples operadores simultáneos, migrar la lógica crítica a un backend gratuito externo o Blaze sería una decisión posterior con costos/condiciones que deben aprobarse; esta versión no lo requiere.

## Offline

Garantías:

1. SOS se guarda primero en IndexedDB con UUID y hora original.
2. No se afirma enviado hasta que RTDB acepta la escritura.
3. Reintento usa el mismo ID; `!data.exists()` evita duplicado/reseteo.
4. Al recuperar conexión, restaurar sesión o cada 15 s se reintenta mientras la app esté abierta.
5. Tour/punto de encuentro/última ubicación quedan en IndexedDB y se marcan como desactualizados.

Límites:

- Pestaña/navegador completamente cerrado sin red: no se ejecuta JavaScript ni se envía nada. Se sincroniza al reabrir con conexión.
- Sistema operativo puede suspender la pestaña; el SOS pendiente espera reanudación.
- Sesión revocada o emergencia >24 h: regla rechaza el envío diferido; la UI informa fallo y recomienda llamar.
- Sin GPS se registra sin coordenada; sin datos WhatsApp/chat fallan, pero una llamada de voz puede funcionar. El 123 es la vía externa.
- Solo se conservan mosaicos ya visitados; no hay mapa completo offline.

## Privacidad

- Turista sin cuenta tradicional: solo nombre y UID anónimo.
- No hay rastreo continuo del turista; una lectura puntual solo al confirmar SOS.
- Ubicación del guía visible solo por grupo y operadores autorizados; al finalizar se cierra.
- OpenStreetMap recibe la IP al solicitar tiles. Para alto tráfico usar proveedor con condiciones adecuadas.
- Auditoría, alertas y mensajes no se borran automáticamente. Definir retención antes de operación masiva.
- No se envía nombre/mensaje a servicios de push externos; los avisos locales usan Notification API del dispositivo.

## Dependencias

Angular 19 es requisito. Se mantiene override `websocket-driver@0.8.3` que elimina la alerta crítica de producción. `npm audit --omit=dev` conserva avisos de la rama Angular 19 y Firebase; no ejecutar `audit fix --force` porque migraría de versión mayor. Revisar periódicamente y planear actualización cuando el requisito 19 cambie.

## Recomendaciones

- Cambiar contraseña temporal del admin inmediatamente.
- Activar App Check cuando se disponga de dominio/clave reCAPTCHA.
- Restringir API key web por HTTP referrer.
- No compartir código temporal fuera del grupo; rotarlo al terminar.
- Monitorear Spark usage y mantener una política de retención de datos.
- Para notificación con panel cerrado, no simular FCM desde el cliente: requiere backend y credencial privada; no está incluido en esta versión gratuita.
