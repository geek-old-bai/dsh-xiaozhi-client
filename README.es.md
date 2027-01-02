<p align="center"><img src="./icon.svg" width="76" height="76" alt="Xiaozhi"></p>

<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.ja.md">日本語</a> · <a href="README.ru.md">Русский</a> · <a href="README.ko.md">한국어</a> · <b>Español</b>
</p>

<h1 align="center">Cliente Xiaozhi para DSH</h1>

<p align="center">
  Integra llamadas de voz con Xiaozhi en tu complemento de <a href="https://github.com/deepseek-ai/deepseek-harness">DeepSeek Harness</a> y permite que los usuarios invoquen tus herramientas con la voz.
</p>

<p align="center">
  <code>@geek-old-bai/dsh-xiaozhi-client</code> · <code>0.6.11</code> · TypeScript · <a href="LICENSE">MIT</a>
</p>

<p align="center">
  <a href="#install">Instalación</a> · <a href="#voice">Integración de voz</a> · <a href="#mcp">Herramientas MCP</a> · <a href="#privacy">Privacidad</a> · <a href="#faq">Preguntas frecuentes</a>
</p>

![La interfaz controla las llamadas y el complemento del proyecto registra las herramientas MCP. El cliente conecta con Xiaozhi, procesa el audio y dirige las llamadas a herramientas.](docs/assets/client-overview.es.svg)

> **¿Dónde está el botón de llamada?** Abre **小智客户端** en la barra lateral de DSH. En **小智官方** puedes iniciar una llamada. Usa **小智设备** para la activación y las pruebas OTA. Skydive añade **DSH 助手** al mismo panel. La instalación no inicia llamadas ni activa el micrófono.

## Funciones

### Habla con Xiaozhi desde tu interfaz

Sin conexión activa, pulsa **Xiaozhi → Servidor propio** arriba a la izquierda. Guarda solo la URL OTA, por ejemplo `http://127.0.0.1:8003/xiaozhi/ota/`. El puerto WebSocket se obtiene de OTA. Con xiaozhi-esp32-server puedes escribir sin micrófono. La lectura de resultados envía resúmenes filtrados al historial del servidor. En modo oficial el texto queda como borrador.

Asigna la activación, el inicio de la llamada, la escucha y el cierre a tus propios botones. Una vez habilitada la voz, di «你好小智» para que Xiaozhi te escuche. Puedes interrumpir su respuesta hablando. El cliente gestiona las solicitudes OTA oficiales, la conexión WebSocket y el audio Opus. Si la conexión se interrumpe brevemente, intenta recuperarla.

### Deja que Xiaozhi use tus herramientas

> **Tú**　Usa el conversor para pasar 3 centímetros a milímetros.<br>
> **Complemento de ejemplo**　Recibe `{"cm":3}` y devuelve «30 mm».

`self.get_device_status` indica la conexión y el formato de audio. `dsh_task_report` consulta el estado de la conversación actual de DSH.

### Detecta la voz en tu equipo y elige los modelos

Por defecto, **Sherpa-ONNX** reconoce la frase de activación en chino, **Silero VAD** detecta cuándo hablas y **WebRTC AEC3** reduce el eco. Puedes añadir verificación del hablante, reconocimiento en tiempo real y síntesis de voz con Kokoro. El chat puede usar el modelo predeterminado de DSH o el que elija el complemento.

Los modelos se descargan cuando hacen falta. La frase se detecta localmente. Las llamadas oficiales requieren internet y envían audio a Xiaozhi. [Origen y descarga de modelos](models/NOTICE.md) · [Datos compartidos](#privacy)

<a id="install"></a>

> **Instalación desde el código fuente** — Git excluye `dist/`. Al [instalar las dependencias](#build) en la raíz, `prepare` genera la carpeta. Ejecuta la comprobación y [añade la carpeta local a DSH](#local).

**Llamadas en segundo plano**. En la aplicación de escritorio, el micrófono permanece activo por defecto al cambiar de aplicación o de espacio en macOS o al minimizar DSH durante una llamada. Se apaga al bloquear el equipo o ponerlo en reposo. La captura se pausa si no se puede verificar la sesión. Puedes desactivar esta función en los ajustes de voz.

## Instalación

**Todavía no está publicado en npm.** Instala desde Git, un ZIP o una carpeta local. El paquete se llama `@geek-old-bai/dsh-xiaozhi-client` y su ID en el host es `geek-old-bai-xiaozhi-client`. Ambas versiones proporcionan `xiaozhiClient`. Activa solo una por perfil.

| Objetivo | Pasos |
| --- | --- |
| Probar en DSH de escritorio | [Extraer](#zip) → [Compilar y comprobar](#build) → [Añadir carpeta](#local) |
| Usar DSH Web | [Compilar y comprobar](#build) → [Instalar desde la terminal](#cli) |
| Instalar desde Git en el escritorio | [Pegar la URL de Git](#git-url) |
| Desarrollar o actualizar | [Clonar](#clone) → [Compilar y comprobar](#build) |

El escritorio y la web usan los perfiles `desktop` y `web` respectivamente. Habilita una sola copia por perfil. Si usas una versión personalizada, prueba en otro perfil y comprueba que tu interfaz admita la versión 0.6.11. Los comandos usan Windows PowerShell.

<a id="zip"></a>

### 1. Prepara el código

Extrae el ZIP y abre la carpeta que contiene `package.json`, `cordis.patch.yml` y `src`. Si ya tienes el código, pasa al siguiente paso. También puedes usar **Code → Download ZIP** en GitHub.

<a id="build"></a>

### 2. Compila y comprueba

Usa Node.js 24 o posterior. Abre PowerShell en la raíz del complemento y elige npm o pnpm. Si cambias de gestor de paquetes, usa una copia limpia del código.

**npm (predeterminado)**

```powershell
npm ci
npm run check
(Get-Location).Path
```

<details>
<summary><b>pnpm (probado con 12.4.1)</b></summary>

```powershell
pnpm install --frozen-lockfile
pnpm check
(Get-Location).Path
```

</details>

Esta salida indica que la compilación y las cuatro comprobaciones locales se completaron correctamente. El último comando imprime la ruta para instalar en el escritorio.

```text
PASS @geek-old-bai/dsh-xiaozhi-client 0.6.11 · 4/4 本地接口通过
```

La comprobación se ejecuta en otro proceso sin activar el micrófono, descargar modelos ni contactar con Xiaozhi. Para comprobar la ventana abierta de DSH, consulta [Integración de voz](#voice).

<a id="local"></a>

### 3. Añade el complemento a DSH

**Escritorio** Abre **Complementos → Añadir complemento → Instalar complemento de terceros**. Selecciona la carpeta del paso 2 o pega su ruta. Comprueba que contenga directamente `package.json`, `cordis.patch.yml` y `dist/`. Instala y verifica que `@geek-old-bai/dsh-xiaozhi-client` esté habilitado. Conserva la carpeta porque DSH crea un enlace a ella.

<a id="cli"></a>

**Web** En la misma carpeta, comprueba que tienes `dsh` y añade el complemento al perfil `web`.

```powershell
dsh --version
$pluginPath = (Get-Location).Path
dsh plugin --profile web add "$pluginPath"
dsh plugin --profile web list '@geek-old-bai/dsh-xiaozhi-client'
dsh web --dump-config | Select-String -SimpleMatch '@geek-old-bai/dsh-xiaozhi-client'
```

Cuando aparezca en la lista y en la configuración, ejecuta `dsh web`. Si ya estaba activo, guarda el trabajo antes de reiniciar el proceso. Usa `dsh.cmd` si PowerShell bloquea `dsh.ps1`. Estos comandos solo afectan a la web. La aplicación de escritorio gestiona su propio perfil.

### Instalación desde Git

<a id="git-url"></a>

> **La instalación directa requiere compilar las dependencias Git.** Si se omite `prepare` o falta `dist/index.js`, [clona el repositorio](#clone) e instala las dependencias. Si los scripts están desactivados, ejecuta `npm run build` o `pnpm build` antes de la comprobación.
>
> `ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED` / `EALLOWSCRIPTS` — Para estos errores, instala desde el código fuente como se explica arriba.

Si macOS muestra `ERR_PNPM_UNEXPECTED_STORE` (`v10` → `v11`), cierra DSH con ⌘Q. En la raíz del código fuente ejecuta `bash scripts/repair-desktop-store.command` y vuelve a intentar la instalación. La herramienta guarda una copia de las dependencias y usa el pnpm incluido con el archivo de bloqueo existente.

<details>
<summary><b>Instalar con una URL de Git en el escritorio o en la web</b></summary>

1. En DSH abre **Complementos → Añadir complemento → Instalar complemento de terceros**.
2. Pega la URL completa de Git.

   ```text
   https://github.com/geek-old-bai/dsh-xiaozhi-client.git
   ```

3. Confirma que el origen sea `geek-old-bai/dsh-xiaozhi-client` y acepta la instalación.
4. Verifica que `@geek-old-bai/dsh-xiaozhi-client` esté habilitado en la lista.

Si DSH requiere un protocolo explícito, usa `git+https://github.com/geek-old-bai/dsh-xiaozhi-client.git`. Si aparece `Repository not found`, comprueba la visibilidad del repositorio y tus permisos.

**Web** Usa este comando en lugar de añadir una carpeta. Después [comprueba la instalación e inicia DSH](#cli).

```powershell
dsh plugin --profile web add github:geek-old-bai/dsh-xiaozhi-client
```

</details>

<a id="clone"></a>

<details>
<summary><b>Clonar y actualizar el código</b></summary>

Ejecuta estos comandos donde quieras guardar el complemento.

```powershell
git clone https://github.com/geek-old-bai/dsh-xiaozhi-client.git
Set-Location .\dsh-xiaozhi-client
```

[Compila y comprueba](#build) y luego [añádelo a DSH](#local). Para actualizar, termina la llamada, ejecuta `git pull --ff-only` en el repositorio y repite la compilación y la comprobación con el mismo gestor.

</details>

<a id="voice"></a>

## Integración de voz

Declara `inject: ['xiaozhiClient']` en el **punto de entrada de la interfaz**. Accede al servicio con `ctx.xiaozhiClient`. Vincula la activación, la llamada y el cierre a acciones del usuario.

| Acción del usuario | Respuesta de la interfaz |
| --- | --- |
| Abrir el panel de voz | Comprueba la conexión al host con `client.checkVoiceRoutes(signal)`. |
| Vincular por primera vez | Ejecuta `client.ota.check(signal)`. Muestra el botón para solicitar el código solo si hace falta activar. |
| Llamar | Guarda el objeto `call` de `client.callCurrent(events)` y ejecuta `await call.start()`. |
| Consultar estado y subtítulos | Actualiza el estado con `events.state` y muestra las intervenciones de ambos con `events.caption`. |
| Activar la escucha, interrumpir o colgar | Usa `call.wakeNow()`, `call.interrupt()` o `call.close()` respectivamente. |

<details>
<summary><b>Comprobar el servicio de voz en la ventana actual</b></summary>

```ts
async function checkClient(ctx: {
  xiaozhiClient: {
    version: string
    checkVoiceRoutes(signal: AbortSignal): Promise<{ ok: boolean; message: string }>
  }
}) {
  const client = ctx.xiaozhiClient
  const result = await client.checkVoiceRoutes(AbortSignal.timeout(8000))
  return { version: client.version, ...result }
}
```

Al cargar la interfaz, ejecuta `const result = await checkClient(ctx)` y muestra `result.message`. Si `result.ok` es `false`, resuelve el problema antes de permitir llamadas.

</details>

<details>
<summary><b>Comprobar y activar el dispositivo</b></summary>

Tras obtener `ctx.xiaozhiClient`, sigue esta secuencia. Cada solicitud de red debe iniciarse por una acción del usuario.

| Acción | Método | Resultado |
| --- | --- | --- |
| Última consulta | `client.ota.last(signal)` | Lee el registro local. `null` indica que no hay datos. |
| Comprobar dispositivo oficial | `client.ota.check(signal)` | Consulta OTA en línea. Si devuelve `activation-required`, muestra el botón para solicitar el código. |
| Solicitar código | `client.ota.activation('get-activation-code', signal)` | Muestra brevemente las seis cifras solo si `state === 'code'`. El usuario las introduce en la [consola de Xiaozhi](https://xiaozhi.me/console/). |
| Comprobar vinculación | `client.ota.activation('check-device-binding', signal)` | `bound` significa vinculado. Con `pending` hay que esperar. |

Aquí `client` es `ctx.xiaozhiClient`. Crea un `AbortController` por operación, pasa su `signal` y llama a `abort()` al cerrar el panel. No registres los códigos de activación. [Protocolo de activación](src/activation-contract.ts)

</details>

<details>
<summary><b>Observar la activación por voz en el dispositivo</b></summary>

Registra el observador en `apply(ctx)` de la interfaz. La suscripción no enciende el micrófono y se cancela al descargar el complemento de la memoria.

```ts
const controller = new AbortController()
ctx.effect(() => () => controller.abort(), 'Cancelar la suscripción a Xiaozhi')
ctx.xiaozhiClient.observe((state) => {
  console.log(state.active ? state.wake : 'Micrófono apagado')
}, controller.signal)
```

</details>

[Eventos y controles](src/device/live-call.ts) · [Servicio de interfaz](src/service.ts) · [Ajustes de voz](src/audio/settings.ts)

<a id="mcp"></a>

## Registrar herramientas MCP

En las llamadas oficiales, el host ofrece a Xiaozhi las herramientas registradas. MCP permanece desactivado en la simulación local de bucle invertido. Este ejemplo registra un conversor y lo retira al desactivar el complemento.

Pon el código en el **punto de entrada del complemento de terceros en el host de DSH**. Si ambos proyectos comparten una carpeta superior, ejecuta `npm install -D ../dsh-xiaozhi-client` o `pnpm add -D ../dsh-xiaozhi-client` en tu complemento para obtener los tipos locales. Habilita ambos en el mismo perfil para que DSH inyecte el servicio.

```ts
import type { XiaozhiMcp } from '@geek-old-bai/dsh-xiaozhi-client/mcp'

export const name = 'example-unit-tools'
export const inject = ['xiaozhiClient']

export function apply(ctx: {
  xiaozhiClient: { mcp: XiaozhiMcp }
  effect(init: () => () => void, description?: string): void
}) {
  ctx.effect(() => ctx.xiaozhiClient.mcp.registerTool(
    {
      name: 'example.cm_to_mm',
      description: 'Convertir centímetros a milímetros',
      inputSchema: {
        type: 'object',
        properties: { cm: { type: 'number', description: 'Longitud en centímetros' } },
        required: ['cm'],
        additionalProperties: false,
      },
    },
    ({ cm }, { signal }) => {
      signal.throwIfAborted()
      if (typeof cm !== 'number' || !Number.isFinite(cm * 10)) throw Error()
      return `${cm * 10} mm`
    },
  ), 'Registrar el conversor de Xiaozhi')
}
```

**Prueba** Al habilitar el ejemplo, `tools/list` debe incluir el estado del dispositivo y `example.cm_to_mm`. Pide a Xiaozhi que convierta 3 cm a milímetros con la herramienta. Si decide enviar `tools/call` con `{"cm":3}`, el resultado será «30 mm». Al desactivar el complemento, DSH ejecuta la función de limpieza de `ctx.effect` e invalida las llamadas anteriores. Vuelve a conectarte para actualizar la lista si está en caché.

### Límites y permisos

- **Registro** Hasta 31 herramientas externas por host. El nombre empieza por una letra latina y admite hasta 64 letras ASCII, dígitos, puntos, guiones y guiones bajos. El prefijo `self.` está reservado. Los duplicados generan un error.
- **Entrada** Objeto plano de hasta 16 campos de tipo `string`, `number`, `integer` o `boolean` con restricciones `enum` opcionales. Marca los campos obligatorios con `required`. Se rechazan argumentos no declarados.
- **Llamadas** Cada herramienta debe haberse descubierto antes. Se puede usar una vez por turno, cuando el usuario termina de hablar y antes del fin del turno. La activación y los subtítulos por sí solos no ejecutan herramientas. Devuelve entre 1 y 2048 caracteres en 5 segundos. Propaga `signal` a las operaciones asíncronas y detén el trabajo si se interrumpe, se agota el tiempo o se retira el complemento.
- **Datos** Xiaozhi recibe nombres, descripciones, definiciones de parámetros y resultados de texto correctos. Instala solo complementos de confianza. Cada proyecto comprueba los permisos, solicita confirmación y elimina información sensible de la respuesta. Retirar una herramienta no revierte acciones ya realizadas.

[Tipos de MCP](types/mcp.d.ts) · [Pruebas de herramientas](tests/mcp.test.ts)

<a id="privacy"></a>

## Datos y privacidad

- Los pesos se descargan cuando hacen falta y no se incluyen en el paquete. [Fuentes, sumas de comprobación y licencias](models/NOTICE.md)
- La activación oficial envía por defecto el texto de la frase detectada. Tras la activación, Xiaozhi recibe el audio de la llamada y los resultados de las herramientas.
- Si combinas audio local con un modelo en la nube, su proveedor recibe el texto de la conversación y el contexto necesario.
- Los datos del dispositivo se guardan en `DSH_HOME/dsh-xiaozhi-client/` o en `.dsh/dsh-xiaozhi-client/` dentro de tu directorio personal si no defines `DSH_HOME`. Las identidades oficiales y simuladas se guardan por separado. No subas configuraciones de dispositivos, códigos, tokens ni grabaciones.

<a id="faq"></a>

## Preguntas frecuentes

<details>
<summary><b>Faltan botones o dependencias, o el modelo no responde</b></summary>

| Síntoma | Solución |
| --- | --- |
| No aparece el botón de auriculares | El chat está en la barra lateral. El acceso junto al cuadro de texto requiere Skydive. |
| npm 404 | Usa la URL completa de Git o una carpeta local. Todavía no hay publicación en npm. |
| `Cannot find package` o API 404 | Ejecuta `npm ls --omit=dev` o `pnpm list --prod` en la carpeta del código. Si faltan dependencias, [vuelve a compilar y comprobar](#build) con el mismo gestor. |
| La comprobación pasa, pero DSH indica versiones incompatibles | Revisa la ruta vinculada y la versión de la interfaz. Guarda el trabajo, termina la llamada y vuelve a cargar DSH. |
| El modelo local no responde al primer uso | Revisa el progreso de descarga de los pesos, la red y la caché. |

</details>

<details>
<summary><b>¿Por qué puedo consultar el dispositivo pero no las tareas de DSH?</b></summary>

En el servicio oficial, los borradores se guardan en el dispositivo. Por defecto, el dispositivo lee los resúmenes filtrados cuando la llamada está libre, incluidas las tareas en segundo plano. El servidor propio recibe texto por defecto y puede guardarlo. En Informes de tareas, cada servicio conserva su preferencia. El servicio oficial no ha confirmado la entrega de texto.

Usa `dsh_task_report` con `all` para el resumen por espacio, `workspace` con un número, `current` para el chat actual o `unread` para el siguiente informe. La cola se borra al colgar.

Pide «Lee el resumen de la tarea actual» para consultar `summary`. Si no hay informe, el cliente puede revisar hasta 512 eventos recientes de la conversación seleccionada y, si el último turno terminó, devolver un resumen con los datos sensibles filtrados. Los resultados anteriores no se leen automáticamente. Despliega la etiqueta sobre la respuesta para ver el nombre de la herramienta.

El robot flotante permite iniciar una llamada. Puedes ocultarlo y cambiar el tiempo de inactividad de 240 segundos en los ajustes de llamada. El temporizador se reinicia al terminar todas las tareas. Tras un corte de red o un cierre por inactividad, un informe nuevo vuelve a conectar la llamada y activa el micrófono si los informes automáticos están habilitados. Colgar manualmente cancela la espera. Puedes desactivar la reconexión. Usa `latest` para consultar el último resumen.

Las extensiones pueden ocultar el acceso lateral y el robot sin cortar la llamada compartida mediante `ui.controlVisibility?.({ sidebar: false, floating: false })`. Llama a `dispose()` en el objeto devuelto para restaurar la configuración anterior.

</details>

<details>
<summary><b>Desarrollo y pruebas</b></summary>

| Acción | npm | pnpm |
| --- | --- | --- |
| Comprobar tipos | `npm run typecheck` | `pnpm typecheck` |
| Compilar | `npm run build` | `pnpm build` |
| Comprobar API locales | `npm run check` | `pnpm check` |
| Todas las pruebas | `npm test` | `pnpm test` |

La prueba completa compila, comprueba los servicios y ejecuta simulaciones locales. La compilación verifica las bibliotecas de voz y genera `dist`. Si cambias dependencias, actualiza ambos archivos de bloqueo y verifica la instalación y las pruebas con cada gestor.

</details>

## Licencia

Copyright (c) 2026 geek-old-bai · [MIT](LICENSE) · [Repositorio](https://github.com/geek-old-bai/dsh-xiaozhi-client)

Se permite usar comercialmente, modificar y redistribuir el código propio conservando los avisos de autoría y licencia. Las bibliotecas y modelos externos tienen [sus propias condiciones](THIRD_PARTY_NOTICES.md). Este cliente se desarrolla de forma independiente.
