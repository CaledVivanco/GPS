# VivaGo GPS

Plataforma de seguimiento y seguridad turística para **VivaGo Experience · Cartagena de Indias**.

**Producción:** https://gps-viavgo.web.app  
**Proyecto Firebase:** `gps-viavgo` · **Plan:** Spark gratuito · Sin Cloud Functions · Sin tarjeta

Angular 19 con NgModules · Firebase Authentication + Realtime Database + Hosting · Leaflet/OpenStreetMap · PWA offline-first con IndexedDB y Service Worker.

## Estado

La aplicación real está desplegada y operando completamente con servicios gratuitos de Firebase:

- Hosting: https://gps-viavgo.web.app
- Authentication: Email/Password para administración, guías y staff; acceso anónimo para turistas.
- Realtime Database: `gps-viavgo-default-rtdb`, región `us-central1`.
- Reglas por rol y por `tourId` publicadas.
- PWA de producción con service worker y caché de mapas visitados.
- Administrador inicial habilitado.
- Sin Cloud Functions, Secret Manager, Cloud Scheduler, Blaze ni cobros asociados.

Los avisos de nuevas alertas usan notificaciones locales del navegador y sonido mientras el panel de administración o staff está abierto. El envío push con el panel cerrado requiere un backend y no forma parte de esta versión gratuita.

## Ejecutar

Requisitos: Node 22, npm 10 y Firebase CLI 15.

```powershell
cd "C:\Users\ASUS\Documents\ChatGPT\GPS Para VivaGo Experience"
npm install
npm start
```

Abrir http://localhost:4200.

La configuración de desarrollo y producción apunta directamente a Firebase real `gps-viavgo`. No usa emuladores ni datos de ejemplo.

## Compilar y desplegar gratis

```powershell
npm run build
firebase deploy --only auth,database,hosting --project gps-viavgo
```

No ejecutar despliegues de Functions: el proyecto no las usa.

## QR turístico

El QR permanente debe apuntar a:

```text
https://gps-viavgo.web.app/acceder
```

El turista escribe su nombre y el código de seis dígitos que le comparte el guía. El acceso crea una cuenta anónima y una sesión temporal aislada al recorrido.

## Operación

1. Administración crea guías/staff en **Equipo**.
2. Crea recorridos en **Recorridos**, asigna guía y staff.
3. Pulsa **Iniciar recorrido**: genera un código temporal de 15 minutos.
4. El guía entra a `/guia`, autoriza ubicación precisa e inicia GPS. La señal se renueva cada 10 s y puede redefinir el punto de encuentro usando su ubicación actual.
5. Los turistas entran por QR y código.
6. El botón SOS crea una alerta visible al instante en admin/staff autorizado, con sonido y aviso local.
7. Admin o staff asume la alerta, registra acciones y la resuelve.
8. Administración finaliza el recorrido: revoca sesiones, invalida código y apaga presencia.

## Arquitectura gratuita

- Las operaciones que antes requerían Functions se ejecutan con transacciones del SDK Firebase y reglas RTDB.
- Roles: perfil `users/{uid}` activo con rol `admin`, `guide` o `staff`.
- Turistas: `signInAnonymously`, claim nativo `sign_in_provider=anonymous`, sesión `temporarySessions/{uid}` con código y vencimiento.
- Códigos: índice privado `tourCodes/{codigo}` legible solo por usuarios autenticados que conozcan el código exacto; el cliente lo valida y las reglas verifican tour activo, vigencia y ventana de ingreso.
- Ubicación: escritura directa validada para el guía asignado de un tour activo, timestamps de servidor y control de señal.
- SOS: creación directa del turista con ID estable y cola IndexedDB; transacción CAS y reglas impiden doble atención.
- La máquina de estados de alertas se aplica en cliente autenticado y en reglas: guía confirma recepción, staff/admin asume, solo responsable/admin resuelve, solo admin asigna o cancela.
- PWA Angular cachea shell, fuentes, iconos y hasta 320 mosaicos visitados por 7 días.

## Pruebas

```powershell
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21'
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
npm test
npm run test:rules
```

- `npm test`: 11 pruebas unitarias de cola SOS, idempotencia, dominio y estados GPS.
- `npm run test:rules`: 18 pruebas de reglas con emulador RTDB aislado, aislamiento A/B, permisos, SOS, chat, punto de encuentro del guía y carga concurrente 3×40.

Las pruebas usan un proyecto de emulador aislado y nunca escriben en `gps-viavgo`.

## Límites gratuitos y reales

- Spark permite 100 conexiones simultáneas en RTDB, 1 GB almacenado y 10 GB/mes de descarga. Para varios grupos pequeños es suficiente; monitorear uso antes de crecer.
- No hay push remoto con paneles cerrados. Admin/staff reciben alertas en tiempo real y aviso local mientras la PWA esté abierta.
- El navegador puede suspender pestañas en segundo plano; el GPS del guía requiere mantener la PWA activa y con permiso de ubicación precisa.
- SOS offline se guarda en IndexedDB y se sincroniza al reabrir con conexión dentro de la ventana de emergencia.
- OpenStreetMap público sirve para bajo tráfico. Para alto volumen usar un proveedor de mosaicos compatible.
- Una PWA no puede garantizar llamada de emergencia ni localización si el dispositivo no tiene GPS, cobertura o batería.

## Documentación

- [Arquitectura](docs/ARCHITECTURE.md)
- [Seguridad y límites](docs/SECURITY.md)
- [Operación y solución de problemas](docs/DEPLOYMENT.md)
