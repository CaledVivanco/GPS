# Arquitectura gratuita · VivaGo GPS

## Componentes

```text
PWA Angular 19 (NgModules, sin SSR)
  ├─ Firebase Authentication: email/password + anonymous
  ├─ Realtime Database: datos por tourId con listeners pequeños
  ├─ IndexedDB: cola SOS, alerta propia y snapshot del tour
  ├─ Angular Service Worker: shell + fuentes + hasta 320 tiles visitados
  └─ Leaflet + OpenStreetMap
Firebase Hosting: archivos estáticos gratuitos
```

No hay servidor propio, Cloud Functions, Blaze ni cobros. Las operaciones críticas se ejecutan con SDK modular Firebase, transacciones RTDB y reglas de seguridad.

## Datos

```text
users/{uid}: uid,email,displayName,phone,role,active,createdAt,updatedAt
assignmentsByUser/{uid}/{tourId}: tourId,role,active,assignedAt
tourAssignments/{tourId}/{uid}: copia consultable por guía/staff
tours/{tourId}: configuración, estado, guía, staffIds, contador, punto encuentro
tourSecrets/{tourId}: code,expiresAt,rotatedAt,rotatedBy  (admin/guía)
tourCodes/{codigo}: tourId,expiresAt,active,tourEndAt     (solo autenticado)
temporarySessions/{uid}: uid,tourId,displayName,accessCode,issuedAt,expiresAt,revoked
tourParticipants/{tourId}/{uid}: proyección de sesiones activas
guideLocations/{tourId}: guideId,lat,lng,accuracy,capturedAt,updatedAt,status,connection
sosAlerts/{tourId}/{alertId}: alerta, estado, responsable e historial de eventos
messages/{tourId}/{messageId}: chat del grupo
auditLogs/{logId}: acciones admin/guía/staff
```

## Roles

- **Admin:** perfil activo `role=admin`. Gestiona usuarios (cuentas secundarias Firebase), tours, asignaciones, estados, códigos, alertas y auditoría.
- **Guía:** perfil activo `role=guide`, solo tours con `tours/{id}.guideId == uid`. Transmite GPS, consulta participantes, rota código y confirma recepción de SOS.
- **Staff:** perfil activo `role=staff`, solo tours cuyo `staffIds/{uid}` sea verdadero. Monitorea, asume, reasigna atención según rol y resuelve si es responsable.
- **Turista:** usuario Firebase anónimo con sesión `temporarySessions/{uid}` vigente. No comparte ubicación continua.

## Acceso por QR y código

1. QR permanente → `https://gps-viavgo.web.app/acceder`.
2. Turista ingresa nombre + código de seis dígitos.
3. Cliente hace `signInAnonymously`; lee únicamente `tourCodes/{codigo}`.
4. Verifica que el índice esté activo y vigente. No necesita leer el tour antes de estar vinculado.
5. Crea su `temporarySessions/{uid}` con `accessCode`; la regla comprueba código→tour, tour activo, ventana de ingreso, vencimiento máximo y UID.
6. Crea `tourParticipants` e incrementa `participantCount` con transacción.
7. Al salir elimina su participación, decrementa contador y borra su sesión.
8. Al finalizar/cancelar, admin revoca todas las sesiones, limpia participantes, invalida código y apaga ubicación. El auth listener del turista cierra sesión.

## GPS

- `watchPosition` de alta precisión; máximo una escritura cada 5 s y sin publicar si el desplazamiento es <2.5 m durante 15 s.
- Reglas: solo guía asignado, tour activo, lat/lng/precisión válidas, timestamps de servidor y captura no antigua.
- `onDisconnect` escribe offline. La UI considera señal vencida tras 30 s y distingue pausa/offline/espera.
- Solo el guía transmite. El turista únicamente adjunta una lectura puntual al confirmar SOS.

## SOS y concurrencia

- UUID y `createdAt` se generan una vez y se guardan en IndexedDB antes de red.
- Éxito de escritura significa confirmación del servidor. Errores de permiso no se presentan como enviados.
- Reintentos usan el mismo path; regla `!data.exists()` impide sobrescribir una alerta ya atendida.
- `runTransaction` sobre la alerta implementa compare-and-set para “Asumir atención”. Dos operadores compitiendo: solo uno modifica; el otro recibe conflicto.
- Reglas limitan mutaciones por rol y preservan campos originales: tour, sesión, turista, coordenadas, mensaje y fechas.
- El historial crece dentro de la alerta; admin lo consulta globalmente mediante `sosAlerts`, staff solo sus tours.

## Avisos

Sin backend no se puede custodiar una credencial FCM privada ni enviar push remoto. La PWA usa:

- actualización RTDB en tiempo real;
- toast persistente;
- Web Audio para tono de alerta configurable;
- Notification API local cuando el usuario concede permiso y el panel está abierto.

El botón indica “Activar avisos”, no promete entrega con la aplicación cerrada.

## PWA y offline

- `ngsw-config.json` cachea shell, fuentes, iconos y mosaicos visitados.
- IndexedDB `vivago-gps`: `pending_sos`, `tour_snapshots`, `own_alerts`.
- Snapshot conserva datos esenciales y última ubicación con marca de tiempo.
- SOS offline se sincroniza cuando vuelve `online`, al restaurar la sesión y por reintento periódico mientras la app sigue abierta.

## Escala gratuita

La arquitectura no impone límite de tres grupos. El límite real es el plan Spark: 100 conexiones simultáneas RTDB, 1 GB almacenado y 10 GB/mes de descarga. Un grupo de 40 turistas consume hasta 40 conexiones de lectura, además de guía/staff/admin. Para pilotos pequeños o medianos monitorear el panel de uso; al acercarse a cuotas gratuitas, reducir frecuencia, cantidad de paneles o pasar a infraestructura pagas solo con decisión explícita.

## Decisiones

- Sin Functions: se elimina dependencia de Blaze.
- Sin claims personalizados: el rol se toma del perfil activo en cada regla.
- Códigos de seis dígitos con índice privado: simplicidad operativa; rotación de 15 minutos, tour activo y sesión aislada. Para mayor resistencia a fuerza bruta en línea se recomienda App Check/monitorización.
- Sin Firebase Analytics obligatorio: no se carga seguimiento de usuarios.
