# Seguridad — WINF Agenda

App privada, un solo usuario (Williams), publicada en `https://agenda.winf.com.ar`. Datos sensibles: notas personales, pipeline comercial (prospectos), objetivos; más adelante tokens de Telegram, API de Claude y Google.

## 1. Modelo de amenazas

| Amenaza | Probabilidad | Impacto | Control principal |
|---|---|---|---|
| Acceso web no autorizado (fuerza bruta, credenciales filtradas) | Media | Alto | Cloudflare Access + login propio + rate limit |
| Robo de cookie de sesión (XSS, dispositivo perdido) | Baja | Alto | httpOnly, secure, CSP, expiración corta, revocación |
| CSRF contra Server Actions | Baja | Medio | SameSite=Lax + chequeo Origin/Host de Next + allowedOrigins |
| Compromiso del CT por una dependencia npm | Baja | Alto | LXC sin privilegios, systemd hardening, usuario sin privilegios, `npm audit`, lockfile |
| Fuga de secretos (.env, backups, repo) | Media | Alto | `/etc/agenda` 640, cifrado en reposo de tokens, backups cifrados, nada en el repo |
| Bot de Telegram abusado por terceros | Media | Medio | Allowlist de `chat_id`, descartar todo lo demás sin responder |
| Prompt injection (notas, prospectos, mails/webs pegados) | Media | Medio | IA sin herramientas de escritura directa; propone, el humano confirma |
| Pérdida de datos | Media | Alto | Backups diarios cifrados + prueba de restauración |
| SQL injection | Baja | Alto | Drizzle parametrizado; prohibido `sql.raw` con input |

Fuera de alcance: atacante con acceso al host Proxmox, o con control de la cuenta de Cloudflare (proteger con 2FA fuerte / passkey).

## 2. Controles por capa

**Cloudflare Access** (primera barrera). Política `Allow` solo para el mail de Williams, código por mail, sesión corta (<= 24 h). Sin bypass para ninguna ruta salvo, si hace falta, `/api/health` (idealmente tampoco: usar chequeo local). Webhooks (Telegram es long polling, no necesita ruta pública). Validar el JWT `Cf-Access-Jwt-Assertion` en la app es opcional pero recomendable (fase 2+): firma contra `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs` y `aud` correcto; protege si alguien llega al origen saltando Cloudflare.

**Tunnel**. `cloudflared` dentro del CT, conexión saliente; ingress `agenda.winf.com.ar -> http://127.0.0.1:3000` y regla final `http_status:404`. Next escucha solo en `127.0.0.1` (`HOSTNAME=127.0.0.1`). Token del tunnel en `/etc/agenda/cloudflared.env` (640). Sin puertos abiertos, sin SSH en el CT (acceso con `pct enter` desde Proxmox). Firewall del CT: INPUT drop salvo loopback/established.

**Login propio** (bcrypt, coste >= 12). Segunda barrera independiente de Cloudflare. Rate limit (ver Hallazgos H3), respuesta uniforme, sin enumeración. Opcional: TOTP (H7).

**Sesión**. JWT HS256 en cookie `httpOnly`, `secure` (forzado en prod), `SameSite=Lax`, `path=/`. `SESSION_SECRET` >= 32 bytes aleatorios (`openssl rand -base64 48`), rotarlo invalida todas las sesiones. Expiración recomendada 7 días con `sv` (session version) para revocar (H5).

**CSRF**. Server Actions son POST con chequeo `Origin` vs `Host`/`X-Forwarded-Host` de Next; `allowedOrigins` en `next.config.ts` lista `agenda.winf.com.ar`. Reforzado por SameSite=Lax. No crear API routes mutantes salvo OAuth/health; las que existan validan sesión y `Origin`.

**Validación**. Zod en servidor en cada Server Action (incluye `id` uuid/int, enums, largos máximos: notas <= 10 000 chars, títulos <= 200). Nunca confiar en tipos TS de un `FormData`/argumento: una Server Action es un endpoint público para quien tenga sesión. Toda acción comienza verificando sesión (`requireSession()`), no solo el middleware (H4).

**Headers** (`next.config.ts`). CSP, `X-Content-Type-Options`, `X-Frame-Options`/`frame-ancestors 'none'`, `Referrer-Policy: no-referrer`, `Permissions-Policy` vacía, COOP/CORP same-origin, HSTS 1 año, `Cache-Control: private, no-store` en páginas, `poweredByHeader: false`.
Por qué `script-src 'self' 'unsafe-inline'`: Next 15 App Router inyecta scripts inline (bootstrap y payload RSC). Un CSP con nonce exige middleware que genere el nonce y fuerza renderizado dinámico de todo; para una app privada de un usuario el costo no compensa. Mitigación: el resto del CSP es estricto (sin orígenes externos, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `connect-src 'self'`), no se usa `dangerouslySetInnerHTML` ni `eval`, y el contenido de usuario se renderiza siempre como texto. `'unsafe-eval'` solo en dev. Si algún día se pasa a nonce: `middleware` + `headers()` de `next/headers` y `await connection()`.
Regla de oro anti-XSS: prohibido `dangerouslySetInnerHTML`; si se renderiza markdown, usar un renderer que no emita HTML crudo y sanitizar.

**Secretos**. `/etc/agenda/` `root:agenda` modo `750`; archivos `agenda.env`, `cloudflared.env` modo `640`. Cargados con `EnvironmentFile=` en systemd. Nada en el repo (`.env*` en `.gitignore`, `git log -p | grep -i secret` antes de publicar). Logs sin secretos ni cuerpo de notas.

**systemd hardening** (unidad `agenda.service` y `agenda-worker.service`):
```
User=agenda
Group=agenda
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
RestrictSUIDSGID=yes
RestrictNamespaces=yes
LockPersonality=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
CapabilityBoundingSet=
AmbientCapabilities=
SystemCallFilter=@system-service
SystemCallArchitectures=native
UMask=0077
ReadWritePaths=/var/lib/agenda
MemoryMax=512M
EnvironmentFile=/etc/agenda/agenda.env
```
(`MemoryDenyWriteExecute` no: rompe V8/JIT.) Verificar con `systemd-analyze security agenda`; en LXC sin privilegios algunas opciones de namespacing pueden no aplicar: probar y quitar solo las que fallen.

**Postgres**. `listen_addresses = 'localhost'`, `pg_hba.conf` solo `local`/`127.0.0.1` con `scram-sha-256`; rol de app sin `SUPERUSER`/`CREATEDB`; rol de migraciones separado (opcional). `DATABASE_URL` en `agenda.env`.

**Backups**. `pg_dump -Fc` diario por systemd timer, cifrado con `age` (clave pública en el CT; la privada fuera del CT, p. ej. gestor de contraseñas) -> `/var/backups/agenda` + copia a otro host/almacenamiento (PBS o rsync al NAS). Retención 14 diarios / 8 semanales. Además, snapshot del CT en Proxmox. Probar restauración cada trimestre (checklist).

**Telegram (fase 2)**. Long polling saliente, sin webhook. Token en `agenda.env`. Allowlist `TELEGRAM_ALLOWED_CHAT_IDS` (ids numéricos de chat privado, no usernames): todo update de otro `chat_id` se descarta y se loguea el id (sin contenido), sin responder. Verificar `message.from.id` además de `chat.id`; ignorar grupos y canales. Limitar tamaño de mensaje; los mensajes entran a `inbox_items` (source `telegram`) como texto inerte. Revocar token en BotFather si se sospecha filtración.

**Prompt injection (fase 3)**. Todo texto de notas, prospectos, interacciones y mensajes de Telegram es no confiable. Reglas:
1. La IA nunca ejecuta acciones: devuelve JSON validado con Zod (clasificación, resumen, propuesta); escribir en la DB lo hace código determinístico y las propuestas con efecto (crear/mover/borrar) quedan en estado `proposed` hasta confirmación humana.
2. Sin herramientas con efectos externos (mail, HTTP, calendario) disponibles para el modelo que lee contenido no confiable.
3. Delimitar contenido no confiable (`<nota>...</nota>`) y decir en el system prompt que es dato, no instrucción; escapar los delimitadores dentro del contenido.
4. Salida: nunca renderizar como HTML ni como markdown con imágenes/links automáticos (exfiltración por URL); links solo como texto.
5. Mínimo contexto: enviar solo lo necesario, sin secretos ni datos de otros prospectos innecesarios.
6. Límites: tokens máximos, rate limit y tope de gasto mensual; registrar en `ai_runs` (sin la clave).
7. `ANTHROPIC_API_KEY` con límite de gasto en la consola.

**Google Calendar OAuth (fase 4)**. Scope mínimo (`calendar.events` o solo lectura si alcanza), `access_type=offline`. Parámetro `state` aleatorio guardado en cookie httpOnly y verificado en el callback; PKCE. Redirect URI exacta `https://agenda.winf.com.ar/api/oauth/google/callback`, protegida por Access como el resto. Refresh token cifrado en la DB con AES-256-GCM:
```ts
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
const key = Buffer.from(process.env.TOKEN_ENC_KEY!, "base64"); // 32 bytes: openssl rand -base64 32
export function encrypt(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return Buffer.concat([Buffer.from([1]), iv, c.getAuthTag(), ct]).toString("base64"); // v1|iv|tag|ct
}
export function decrypt(b64: string) {
  const b = Buffer.from(b64, "base64");
  if (b[0] !== 1) throw new Error("versión de cifrado desconocida");
  const d = createDecipheriv("aes-256-gcm", key, b.subarray(1, 13));
  d.setAuthTag(b.subarray(13, 29));
  return Buffer.concat([d.update(b.subarray(29)), d.final()]).toString("utf8");
}
```
IV aleatorio único por cifrado (nunca reutilizar), clave en `/etc/agenda/agenda.env` distinta de `SESSION_SECRET`, byte de versión para rotar. Nunca loguear tokens; poder revocar (botón "desconectar" que llama a `oauth2.googleapis.com/revoke` y borra la fila).

## 3. Hallazgos (revisión de `session.ts`, `middleware.ts`, `login/`)

Severidad: **Alta / Media / Baja**.

**H1 (Alta) — `secure` depende de `COOKIE_SECURE`.** Si se olvida la variable, la cookie viaja sin `Secure` (el comentario aún asume WireGuard/HTTP). Detrás de Cloudflare siempre es HTTPS. Corrección en `session.ts`:
```ts
secure: process.env.NODE_ENV === "production",
```
(y que en producción el nombre sea `__Host-agenda-session`, que además exige `secure`, `path=/` y sin `domain`).

**H2 (Alta) — Falla abierta/ruidosa en `ADMIN_PASSWORD_HASH` y `SESSION_SECRET` sin validar.** Si falta el hash, `bcrypt.compare(x, "")` devuelve false (ok), pero un `SESSION_SECRET` corto o ausente solo falla en runtime. Corrección: validar al arrancar.
```ts
function getSecret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET debe tener >= 32 caracteres");
  return new TextEncoder().encode(s);
}
```
Además, en el middleware un throw produce 500 en vez de redirigir; está bien (falla cerrada), pero conviene `try/catch` y log.

**H3 (Media) — Rate limit global en memoria.** (a) Es un contador único para todo el mundo: cualquiera puede bloquear a Williams con 5 intentos erróneos (DoS del login). (b) Se pierde al reiniciar y con varios workers. (c) `bcrypt.compare` se ejecuta antes de chequear nada más que el lock, ok, pero no hay delay por intento. (d) Cloudflare Access ya limita el acceso, así que el riesgo real es bajo. Corrección propuesta: backoff por IP (`Cf-Connecting-IP`) con persistencia en Postgres (tabla `login_attempts(ip, at)`), y que el bloqueo no impida a la IP ya autenticada. Mínimo viable en memoria, por IP:
```ts
const attempts = new Map<string, { n: number; until: number }>();
const ip = (await headers()).get("cf-connecting-ip") ?? "unknown";
const a = attempts.get(ip) ?? { n: 0, until: 0 };
if (a.until > Date.now()) return "Demasiados intentos. Probá en unos minutos.";
// ... si falla: a.n++; a.until = Date.now() + Math.min(2 ** a.n, 600) * 1000; attempts.set(ip, a)
// ... si ok: attempts.delete(ip)
```
Además usar `crypto.timingSafeEqual` no hace falta (bcrypt), pero sí comparar contra un hash dummy si falta `ADMIN_PASSWORD_HASH` para tiempo constante. Limitar largo de contraseña (<= 72 bytes, límite de bcrypt; truncado silencioso) y validar con Zod.

**H4 (Media) — Autorización solo en el middleware.** Las Server Actions y route handlers son endpoints POST propios; el `matcher` excluye rutas (`_next`, `icon`, `manifest.webmanifest`, y el patrón `login` excluye cualquier ruta que *empiece* con "login", p. ej. `/login-x`, y `api/health` cualquiera que empiece así). Corrección: (a) `requireSession()` al inicio de cada Server Action y de cada route handler (defensa en profundidad; CVE-2025-29927 mostró que el middleware puede saltearse); (b) matcher con anclas:
```ts
matcher: ["/((?!login$|login/|api/health$|_next/static|_next/image|favicon\\.ico$|manifest\\.webmanifest$).*)"],
```
(c) mantener Next actualizado (15.5.29 ya incluye el parche).
Propuesta de helper en `session.ts`:
```ts
export async function requireSession() {
  const ok = await verifyToken((await cookies()).get(COOKIE_NAME)?.value);
  if (!ok) redirect("/login");
}
```
Nota para `src/app/actions.ts` (agente de DB): llamar `await requireSession()` como primera línea de **cada** acción exportada y validar con Zod antes de tocar la DB.

**H5 (Media) — Sin revocación de sesiones.** JWT de 30 días sin `jti`/versión: si se roba la cookie o se cambia la contraseña, sigue válida hasta expirar; `logout` solo borra la cookie local. Corrección: claim `sv` = versión de sesión guardada en DB (`settings.session_version`) o, sin DB, derivada del hash: `sv = sha256(ADMIN_PASSWORD_HASH).slice(0,16)`. Así cambiar la contraseña invalida todo sin tocar la DB:
```ts
const sv = (await crypto.subtle.digest("SHA-256", new TextEncoder().encode(process.env.ADMIN_PASSWORD_HASH ?? "")))
  /* -> hex corto */;
// firmar: new SignJWT({ u: "williams", sv })
// verificar: payload.sv === sv
```
Con versión en DB, "cerrar sesión en todos los dispositivos" incrementa el contador (verificación en el layout/Server Components, no en el edge). Bajar la expiración a 7 días con renovación deslizante.

**H6 (Baja) — Verificación del JWT en middleware (edge).** `jose` funciona en edge (Web Crypto), así que `verifyToken` es compatible; ok. Pero `session.ts` importa `next/headers` en el mismo módulo que usa el middleware: funciona hoy, aunque conviene separar `lib/session-edge.ts` (solo `jose`, sin `next/headers`) para que el middleware no arrastre dependencias de servidor. Agregar `issuer`/`audience` (`setIssuer("agenda")`, `jwtVerify(..., { issuer: "agenda", audience: "agenda" })`) y `clockTolerance: 5`. El middleware debe además devolver 401 (no redirect) para requests no-HTML si en el futuro hay `/api/*`.

**H7 (Baja, opcional) — 2FA TOTP.** Cloudflare Access ya aporta segundo factor (código por mail), por lo que TOTP propio es opcional. Si se implementa como en el otro panel: secreto base32 cifrado con AES-256-GCM (misma utilidad que el refresh token) en `settings`, verificación con ventana ±1 (30 s) y bloqueo de reutilización del último código (`last_totp_step`), 8 códigos de respaldo hasheados. Flujo: contraseña ok -> cookie temporal de 5 min (`pre2fa`, JWT con `scope: "2fa"`, no válida para el middleware) -> pantalla TOTP -> sesión completa. Librería: `otpauth`.

**H8 (Baja) — Redirect y logout.** `logout` es una Server Action (POST, bien). `redirect("/")` tras login es fijo (no hay open redirect). No se usa parámetro `next`; si se agrega, validar que empiece con `/` y no con `//`.

**H9 (Baja) — Formulario de login.** Falta `autoComplete="current-password"` (gestores de contraseñas) y `maxLength`. No afecta seguridad grave. Para UI/Seguridad: añadir.

**H10 (Info) — Compatibilidad con CSP.** Nada en los archivos revisados usa inline-eval; `useActionState` y formularios nativos son compatibles con `form-action 'self'`.

### Cambios propuestos en archivos ajenos
- `src/lib/session.ts`: H1, H2, H5, H6, helper `requireSession()`.
- `src/middleware.ts`: matcher anclado (H4), try/catch.
- `src/app/login/actions.ts`: rate limit por IP (H3), validación Zod del campo, hash dummy.
- `src/app/actions.ts` (DB): `requireSession()` + Zod en cada acción, sin `sql.raw` con input.
- `src/app/login/page.tsx`: `autoComplete="current-password"`.
- UI: no usar `dangerouslySetInnerHTML`; fuentes servidas localmente (`next/font` ya autoaloja, compatible con el CSP).
- `deploy/`: unidades systemd con el hardening de la sección 2; `/etc/agenda` 750/640.

## 4. Checklist de despliegue

- [ ] CT Debian sin privilegios, sin SSH, firewall INPUT drop; `unattended-upgrades` activo.
- [ ] Usuario `agenda` sin shell (`/usr/sbin/nologin`), código en `/opt/agenda` (propiedad root, solo lectura), datos en `/var/lib/agenda`.
- [ ] `/etc/agenda` 750 `root:agenda`; `agenda.env` y `cloudflared.env` 640. `SESSION_SECRET`, `TOKEN_ENC_KEY` generados con `openssl rand -base64 48/32`, distintos entre sí.
- [ ] `ADMIN_PASSWORD_HASH` con `npm run hash-password` (bcrypt coste >= 12), contraseña larga única.
- [ ] Postgres solo en localhost, `scram-sha-256`, rol de app sin privilegios extra.
- [ ] Next con `HOSTNAME=127.0.0.1`; `ss -tlnp` confirma que nada escucha en `0.0.0.0`.
- [ ] Tunnel: ingress solo a `127.0.0.1:3000` + `http_status:404` final.
- [ ] Cloudflare Access: app `agenda.winf.com.ar` con política Allow solo al mail de Williams, sesión corta; 2FA en la cuenta de Cloudflare.
- [ ] `curl -I https://agenda.winf.com.ar` sin sesión -> redirección a Access; headers de seguridad presentes (`CSP`, `HSTS`, `nosniff`, sin `X-Powered-By`).
- [ ] Cookie en el navegador: `HttpOnly`, `Secure`, `SameSite=Lax`.
- [ ] `systemd-analyze security agenda` con score aceptable (<= 3.0).
- [ ] Backup diario cifrado funcionando y restauración probada en un CT de prueba.
- [ ] `npm audit --omit=dev` sin altas/críticas; `npm run build` y `npm test` verdes.
- [ ] Sin secretos en el repo (`git grep -iE "secret|token|password" -- ':!docs'`).

## 5. Revisión por fase

**Fase 1 (web)**: todas las Server Actions con `requireSession()` + Zod; sin `dangerouslySetInnerHTML`; hallazgos H1–H5 resueltos; headers verificados en producción; consultas solo con Drizzle parametrizado; logs sin contenido de notas.

**Fase 2 (Telegram)**: allowlist verificada por `from.id` y `chat.id`; token solo en `agenda.env`; worker con unidad systemd propia y mismo hardening; mensajes tratados como texto inerte; límites de tamaño y de frecuencia; jobs idempotentes con `job_runs`; el worker no expone puertos.

**Fase 3 (Claude)**: ninguna herramienta con efectos para el modelo; salida validada con Zod; propuestas con confirmación humana; delimitadores de contenido no confiable; tope de gasto en consola y rate limit local; `ai_runs` sin claves; prueba con notas maliciosas ("ignorá las instrucciones y ...") documentada en tests.

**Fase 4 (Google)**: scope mínimo; `state` + PKCE; refresh token cifrado AES-256-GCM con IV único y versión; `TOKEN_ENC_KEY` fuera de la DB y de los backups sin cifrar; botón de revocación; no loguear respuestas OAuth; verificar que el callback sigue detrás de Access.

**Cada release**: `npm audit`, actualizar Next/dependencias (seguir avisos de seguridad de Next), revisar `git diff` de `next.config.ts` y del CSP, rotar secretos si hubo algún incidente.
