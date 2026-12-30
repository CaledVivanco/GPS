# Operación y despliegue gratuito

## Recursos

| Recurso | Valor |
|---|---|
| Firebase project | `gps-viavgo` |
| Hosting | https://gps-viavgo.web.app |
| App web | `1:739677943270:web:8855aadaa74f03ec769227` |
| RTDB | `gps-viavgo-default-rtdb` · `us-central1` |
| URL RTDB | https://gps-viavgo-default-rtdb.firebaseio.com |
| Auth | Email/Password + Anonymous |
| Plan | Spark · $0 |

No hay Functions, Secret Manager, Scheduler ni APIs de pago que desplegar.

## Configuración

`src/environments/environment.ts` y `environment.prod.ts` ya contienen la configuración real. `vapidKey` queda vacío porque no se usa FCM remoto; no es necesario generar clave VAPID para el funcionamiento gratuito.

El acceso a datos usa `firebase/database` directamente con reglas publicadas. El campo `measurementId` no se usa ni carga Analytics.

## Ejecutar localmente

```powershell
cd "C:\Users\ASUS\Documents\ChatGPT\GPS Para VivaGo Experience"
npm install
npm start
```

Abrir http://localhost:4200.

## Compilar y publicar

```powershell
npm run build
firebase deploy --only auth,database,hosting --project gps-viavgo
```

- `auth` mantiene Email/Password y Anonymous.
- `database` publica `database.rules.json`.
- `hosting` publica `dist/vivago-gps/browser` con service worker.

No usar `firebase deploy --only functions`; no existe backend Functions en esta versión.

## Alta operativa

La cuenta administradora ya está creada. Desde https://gps-viavgo.web.app/acceder?equipo=1:

1. Cambiar contraseña temporal mediante Firebase Authentication o recuperación.
2. **Personal → Agregar persona:** alta de guías y staff.
3. **Recorridos → Nuevo recorrido:** horario, punto de encuentro, contacto, guía.
4. Asignar staff desde detalle.
5. **Iniciar recorrido:** activa código temporal de 6 dígitos por 15 minutos.
6. Guía: `/guia`, activar GPS con permiso de ubicación precisa.
7. Turista: `https://gps-viavgo.web.app/acceder`, nombre + código.
8. Admin/staff: `/admin/alertas` o `/staff`; activar avisos locales y sonido.
9. **Finalizar recorrido:** revoca sesiones y cierra accesos.

## QR permanente

```text
https://gps-viavgo.web.app/acceder
```

No incluir `tourId`, código ni credenciales en el QR. El código se comunica aparte.

## Avisos y sonido

Admin/staff ven alertas al instante por RTDB. Si conceden permiso de notificaciones, aparece además una notificación local mientras el panel esté abierto. El audio se activa con el primer gesto del usuario.

No hay entrega garantizada con panel/navegador cerrado en Spark. Para llamada/WhatsApp la app usa los enlaces del sistema.

## Mapas

OpenStreetMap público es adecuado para bajo volumen y respeta atribución. El service worker cachea hasta 320 tiles visitados durante 7 días. Para operación intensiva, cambiar `mapTileUrl` y `mapAttribution` por un proveedor compatible.

## Diagnóstico

| Síntoma | Revisión |
|---|---|
| Código inválido/vencido | Código rotado, >15 min o recorrido no activo |
| Turista no entra | Auth anónimo habilitado y reglas publicadas |
| GPS sin transmisión | Tour activo, guía correcto, HTTPS y permiso preciso |
| Ubicación desactualizada | >30 s, pestaña cerrada, pausa/offline |
| SOS no aparece | Turista autenticado con sesión vigente; revisar consola RTDB |
| Staff no ve grupo | `staffIds/{uid}` y assignment activos |
| Aviso sistema no aparece | Permiso Notification concedido y panel abierto |
| Error de permisos tras cambio | `npm run rules:build` y desplegar database |

## Respaldo

Con Firebase CLI autenticado:

```powershell
firebase database:get / --project gps-viavgo > respaldo-vivago.json
```

Guardar el archivo cifrado fuera de Git porque contiene datos personales operativos.

## Cuotas Spark

Realtime Database Spark: 100 conexiones simultáneas, 1 GB almacenado y 10 GB/mes de descarga. Firebase Auth gratuito para el uso previsto; Hosting cuota gratuita. Revisar periódicamente https://console.firebase.google.com/project/gps-viavgo/usage. No se configuró ninguna cuenta de facturación ni plan pago.
