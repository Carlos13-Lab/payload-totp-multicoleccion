# SDD: soporte multi-coleccion para `payload-totp`

## 1. Resumen ejecutivo

Este documento define el diseno para extender el fork local de `payload-totp` y permitir que una sola instancia del plugin proteja multiples colecciones autenticables de Payload CMS 3.0. El cambio conserva la API legacy basada en `collection: 'users'` y agrega una API nueva basada en `collections: ['users', 'super_users']`.

La arquitectura original se mantiene: secretos TOTP en la coleccion autenticable, campo `hasTotp` virtual, `otpauth` para generar y validar tokens, cookie `-totp` firmada con `payload.secret`, access wrapper `totpAccess`, endpoints globales y vistas Admin propias del plugin.

El cambio principal es reemplazar el supuesto de "coleccion unica fija" por una normalizacion interna y una resolucion dinamica de la coleccion activa desde el usuario autenticado. La UI puede transportar el slug como contexto, pero los endpoints no deben confiar en un slug enviado por el cliente.

## 2. Objetivos

- Soportar `collections: CollectionSlug[]` como configuracion nativa.
- Mantener `collection: CollectionSlug` como configuracion compatible.
- Aplicar campos, hooks, estrategia de auth, vistas y endpoints a todas las colecciones configuradas.
- Evitar duplicar endpoints globales al configurar multiples colecciones.
- Evitar colisiones de sesion TOTP entre usuarios de colecciones distintas.
- Mantener comportamiento identico cuando solo se usa `collection`.
- Evitar `any` y casts `as` en el nuevo diseno propuesto mediante tipos, type guards y helpers pequenos.

## 3. Estado actual

El fork actual define una sola coleccion en `src/types.ts`:

```ts
export type PayloadTOTPConfig = {
    collection: CollectionSlug
    disableAccessWrapper?: boolean
    disabled?: boolean
    forceSetup?: boolean
    forceWhiteBackgroundOnQrCode?: boolean
    totp?: Partial<Pick<TOTP, 'algorithm' | 'digits' | 'issuer' | 'period'>>
}
```

En `src/index.ts`, el plugin recorre `config.collections` y solo inyecta campos, hooks y estrategia cuando `collection.slug === pluginOptions.collection`. Los endpoints globales `/setup-totp`, `/verify-totp` y `/remove-totp` reciben `pluginOptions` y usan ese slug fijo, especialmente en `setSecret` y `verifyToken`.

La cookie TOTP actual usa el nombre `${cookiePrefix}-totp` y firma un JWT con:

```ts
export type TotpTokenPayload = {
    originalStrategy: string
    userId: number | string
}
```

Ese token no incluye la coleccion. En una configuracion multi-coleccion, dos usuarios con ids iguales en colecciones distintas podrian compartir un estado TOTP ambiguo en el mismo navegador.

## 4. Archivos impactados

| Area | Archivo | Cambio esperado |
| --- | --- | --- |
| Tipos publicos | `src/types.ts` | Agregar `collections?: CollectionSlug[]`, conservar `collection?: CollectionSlug`, ampliar JWT con `collection`. |
| Normalizacion | `src/utilities/normalizePluginOptions.ts` | Nuevo helper interno para producir una configuracion normalizada. |
| Resolucion de coleccion | `src/utilities/resolveTotpCollection.ts` | Nuevo helper para validar `req.user.collection` contra la configuracion. |
| Plugin principal | `src/index.ts` | Usar `collections.includes(collection.slug)`, registrar endpoints una sola vez, pasar opciones normalizadas a componentes internos. |
| Endpoints | `src/api/setSecret.ts`, `src/api/verifyToken.ts`, `src/api/remove.ts` | Reemplazar `pluginOptions.collection` por coleccion activa resuelta desde `req.user.collection`. |
| Cookies | `src/setCookie.ts`, `src/strategy.ts`, `src/utilities/removeCookie.ts` | Incluir `collection` en JWT y validar id + coleccion. |
| Hooks | `src/hooks/refreshTotpCookieAfterRefresh.ts`, `src/hooks/deleteCookieAfterLogout.ts`, `src/hooks/setHasTotp.ts` | Refrescar y borrar cookie considerando coleccion. |
| Access wrapper | `src/totpAccess.ts` | Usar helpers tipados para `_strategy` y limitar reglas TOTP a colecciones protegidas cuando aplique. |
| Admin UI | `src/components/Provider/*`, `src/components/views/*`, `src/components/Field/*` | Construir rutas con `collection` como contexto opcional y obtener configuracion TOTP por coleccion. |
| Pruebas | `e2e/*.spec.ts`, `test/*.spec.ts`, `dev/payload.config.ts` | Agregar escenario multi-coleccion y conservar suite legacy. |

## 5. Diseno de configuracion

### 5.1 API publica

La nueva configuracion debe aceptar una coleccion legacy o varias colecciones:

```ts
import type { TOTP } from 'otpauth'
import type { CollectionSlug } from 'payload'

export type PayloadTOTPCollectionConfig = {
    collection: CollectionSlug
    totp?: Partial<Pick<TOTP, 'algorithm' | 'digits' | 'issuer' | 'period'>>
}

export type PayloadTOTPConfig = {
    collection?: CollectionSlug
    collections?: CollectionSlug[]
    collectionOptions?: PayloadTOTPCollectionConfig[]
    disableAccessWrapper?: boolean
    disabled?: boolean
    forceSetup?: boolean
    forceWhiteBackgroundOnQrCode?: boolean
    totp?: Partial<Pick<TOTP, 'algorithm' | 'digits' | 'issuer' | 'period'>>
}
```

`collectionOptions` es opcional y permite configuraciones TOTP diferenciadas por coleccion sin obligar a usarlas. Para una primera implementacion conservadora, puede documentarse como soportada solo para resolver `totp` por coleccion. Si no se define, todas las colecciones usan `pluginOptions.totp`.

Ejemplos:

```ts
payloadTotp({
    collection: 'users',
})
```

```ts
payloadTotp({
    collections: ['users', 'super_users'],
    totp: {
        issuer: 'COLEGAPPS',
    },
})
```

```ts
payloadTotp({
    collections: ['users', 'super_users'],
    collectionOptions: [
        { collection: 'users', totp: { issuer: 'COLEGAPPS Users' } },
        { collection: 'super_users', totp: { issuer: 'COLEGAPPS Admins', algorithm: 'SHA256' } },
    ],
})
```

### 5.2 Normalizacion interna

El plugin no debe propagar la union legacy por todo el codigo. Debe normalizar al inicio.

```ts
import type { CollectionSlug } from 'payload'
import type { PayloadTOTPConfig } from '../types.js'

export type NormalizedPayloadTOTPConfig = Omit<PayloadTOTPConfig, 'collection' | 'collections'> & {
    collections: CollectionSlug[]
    legacyCollection?: CollectionSlug
}

export function normalizePluginOptions(options: PayloadTOTPConfig): NormalizedPayloadTOTPConfig {
    const configuredCollections = [
        ...(options.collection ? [options.collection] : []),
        ...(options.collections ?? []),
    ]

    const collections = [...new Set(configuredCollections)]

    if (collections.length === 0) {
        throw new Error('payload-totp requires `collection` or `collections`.')
    }

    return {
        ...options,
        collections,
        legacyCollection: options.collection,
    }
}
```

Reglas:

- Si se define solo `collection`, el comportamiento es legacy.
- Si se definen `collection` y `collections`, se combinan y se eliminan duplicados.
- Si no se define ninguna, el plugin falla temprano con un error claro.
- Si `collections` contiene un slug que no existe o una coleccion sin `auth`, el plugin debe fallar durante el armado de config con un error descriptivo.

## 6. Cambios en `src/index.ts`

`src/index.ts` debe llamar `normalizePluginOptions(pluginOptions)` una vez al inicio del closure que recibe `config`.

La condicion actual:

```ts
if (collection.slug === pluginOptions.collection) {
    // inyectar TOTP
}
```

debe cambiar por:

```ts
const normalizedOptions = normalizePluginOptions(pluginOptions)

const isProtectedCollection = normalizedOptions.collections.includes(collection.slug)

if (isProtectedCollection) {
    // inyectar TOTP
}
```

### 6.1 Inyeccion por coleccion protegida

Para cada coleccion protegida:

- Mantener `totpSecret` como `text`, oculto y no editable desde Admin.
- Mantener `totpSecretUI` como `ui` con `TOTPField`.
- Mantener `hasTotp` como `checkbox` virtual con `afterRead`.
- Agregar `strategy` en `auth.strategies`.
- Agregar `afterLogout` y `afterRefresh`.
- Envolver `access` con `totpAccess` respetando `disableAccessWrapper` global y por coleccion.

El registro de `strategy` debe evitar duplicados si la coleccion ya la tiene:

```ts
const authStrategies = typeof collection.auth === 'object' ? collection.auth.strategies ?? [] : []
const hasTotpStrategy = authStrategies.some((authStrategy) => authStrategy.name === strategy.name)

const strategies = hasTotpStrategy ? authStrategies : [strategy, ...authStrategies]
```

### 6.2 Colecciones no protegidas

El comportamiento actual envuelve tambien access de colecciones no objetivo y globals. Para preservar retrocompatibilidad, esta regla debe mantenerse por defecto.

Riesgo: en multi-coleccion puede sorprender que un usuario pendiente de TOTP tenga bloqueadas colecciones no protegidas. No se recomienda cambiar esta semantica en el mismo PR porque podria romper instalaciones existentes. Si se quiere evolucionar despues, agregar una opcion explicita como `wrapUnprotectedCollections?: boolean`.

### 6.3 Endpoints globales

Los endpoints deben registrarse una sola vez:

```ts
endpoints: [
    ...(config.endpoints || []),
    {
        handler: setSecret(normalizedOptions),
        method: 'post',
        path: '/setup-totp',
    },
    {
        handler: verifyToken(normalizedOptions),
        method: 'post',
        path: '/verify-totp',
    },
    {
        handler: removeEndpointHandler(normalizedOptions),
        method: 'post',
        path: '/remove-totp',
    },
]
```

No deben generarse rutas por coleccion como `/users/setup-totp`, porque eso agranda la superficie publica y obliga a duplicar compatibilidad. El slug activo se resuelve desde la sesion.

## 7. Resolucion de coleccion en endpoints

### 7.1 Fuente de autoridad

La fuente de autoridad debe ser `req.user.collection`, no el body ni query params. Payload agrega `collection` al usuario tipado (`TypedUser`) cuando autentica contra una coleccion.

La UI puede enviar `collection` como informacion adicional para depuracion o para construir URLs consistentes, pero el endpoint debe ignorarlo para autorizar.

### 7.2 Helper recomendado

```ts
import type { BasePayload, CollectionSlug, TypedUser } from 'payload'
import type { NormalizedPayloadTOTPConfig } from './normalizePluginOptions.js'

export type TotpAuthenticatedUser = TypedUser & {
    hasTotp: boolean
}

export type ResolvedTotpCollection = {
    authConfig: BasePayload['collections'][CollectionSlug]['config']['auth']
    collection: CollectionSlug
    user: TotpAuthenticatedUser
}

export function resolveTotpCollection(args: {
    payload: BasePayload
    pluginOptions: NormalizedPayloadTOTPConfig
    user?: null | TotpAuthenticatedUser
}): null | ResolvedTotpCollection {
    const { payload, pluginOptions, user } = args

    if (!user || !user.collection) {
        return null
    }

    if (!pluginOptions.collections.includes(user.collection)) {
        return null
    }

    const payloadCollection = payload.collections[user.collection]

    if (!payloadCollection) {
        return null
    }

    return {
        authConfig: payloadCollection.config.auth,
        collection: user.collection,
        user,
    }
}
```

Nota de implementacion: si TypeScript de Payload no permite indexar `payload.collections[user.collection]` sin casts, preferir acotar los tipos con helpers genericos o tipos exportados del propio Payload antes que usar `any` o `as`.

### 7.3 `setup-totp`

Cambios:

- Resolver `collection` con `resolveTotpCollection`.
- Rechazar si no hay usuario o la coleccion no esta protegida.
- Validar body con type guard local o schema pequeno.
- Usar opciones TOTP de la coleccion activa.
- Actualizar `payload.update({ collection, id: user.id, data: { totpSecret } })`.
- Llamar `setCookie` incluyendo `collection`.

Patron:

```ts
const resolved = resolveTotpCollection({ payload, pluginOptions, user })

if (!resolved) {
    return Response.json({ message: i18n.t('error:unauthorized'), ok: false })
}

await payload.update({
    id: resolved.user.id,
    collection: resolved.collection,
    data: {
        totpSecret: body.secret,
    },
    overrideAccess: true,
    showHiddenFields: true,
})

await setCookie({
    authConfig: resolved.authConfig,
    collection: resolved.collection,
    cookiePrefix: payload.config.cookiePrefix,
    secret: payload.secret,
    user: resolved.user,
})
```

### 7.4 `verify-totp`

Cambios:

- Resolver coleccion desde `req.user.collection`.
- Usar `getTotpSecret({ collection: resolved.collection, payload, user })`.
- Validar token contra el secret de esa coleccion.
- Regenerar cookie TOTP con `collection`.

El endpoint debe fallar si `user.hasTotp` es falso, igual que hoy.

### 7.5 `remove-totp`

Cambios:

- Resolver coleccion desde `req.user.collection`.
- Rechazar si `forceSetup` esta activo.
- Usar `getTotpSecret` con la coleccion resuelta.
- Actualizar `totpSecret: null` en la coleccion resuelta.
- Borrar solo la cookie TOTP correspondiente al flujo actual.

La implementacion actual ya usa `collection: user.collection` para el `payload.update`, pero obtiene el secret con `pluginOptions.collection`. Ese punto debe corregirse.

## 8. Cookies y JWT

### 8.1 Payload del JWT

El token debe incluir la coleccion:

```ts
import type { CollectionSlug } from 'payload'

export type TotpTokenPayload = {
    collection: CollectionSlug
    originalStrategy: string
    userId: number | string
}
```

La estrategia `totp` debe validar:

- Firma con `payload.secret`.
- `originalStrategy` existe.
- `userId` coincide con el usuario autenticado por la estrategia original.
- `collection` coincide con `originalStrategyResult.user.collection`.

Patron:

```ts
if (
    originalStrategyResult.user?.id === tokenPayload.userId &&
    originalStrategyResult.user.collection === tokenPayload.collection
) {
    return {
        user: {
            ...originalStrategyResult.user,
            _strategy: 'totp',
        },
    }
}
```

### 8.2 Compatibilidad con cookies legacy

Para mantener compatibilidad con `collection: 'users'`, la estrategia debe aceptar tokens antiguos sin `collection` solo si hay exactamente una coleccion configurada o una `legacyCollection`.

Regla:

- Token nuevo con `collection`: validar id + coleccion.
- Token legacy sin `collection`: aceptar solo si `normalizedOptions.collections.length === 1`; usar esa coleccion como fallback.
- Token legacy sin `collection` con multiples colecciones: rechazar y forzar nueva verificacion.

Esto evita que un token antiguo ambiguo autentique equivocadamente en instalaciones multi-coleccion.

### 8.3 Nombre de cookie

Opcion recomendada para PR inicial: conservar `${cookiePrefix}-totp` como nombre de cookie y resolver conflictos con `collection` dentro del JWT.

Ventajas:

- Compatibilidad maxima con tests y despliegues actuales.
- Menos cambios en `afterLogout`, `afterRefresh`, middleware y Playwright.
- Una sola cookie representa el segundo factor de la sesion autenticada actual.

Limitacion:

- Dos sesiones de Payload con colecciones distintas en el mismo navegador y mismo dominio pueden sobrescribir la cookie TOTP. El JWT con `collection` evita aceptar la cookie equivocada, pero no permite mantener dos verificaciones TOTP simultaneas con la misma cookie base.

Opcion futura:

```ts
export function getTotpCookieName(cookiePrefix: string, collection?: string) {
    return collection ? `${cookiePrefix}-${collection}-totp` : `${cookiePrefix}-totp`
}
```

No se recomienda activar esto por defecto en el primer cambio porque rompe el nombre observable de cookie. Puede introducirse mas adelante con `namespaceCookieByCollection?: boolean`.

### 8.4 `afterRefresh`

`refreshTotpCookieAfterRefresh` debe:

- Leer la cookie actual.
- Validar JWT.
- Confirmar que `decoded.userId` coincide con `req.user.id`.
- Confirmar que `decoded.collection` coincide con `req.user.collection`, salvo fallback legacy mono-coleccion.
- Regenerar cookie usando `collection.auth` de la coleccion que ejecuto el hook.

### 8.5 `afterLogout`

`deleteCookieAfterLogout` puede seguir borrando `${cookiePrefix}-totp` si se conserva nombre unico. Si se agrega namespacing opcional, debe borrar:

- La cookie namespaced de `req.user.collection`, si existe.
- La cookie legacy `${cookiePrefix}-totp`, para limpieza compatible.

## 9. UI del Admin

### 9.1 `TOTPProvider`

El provider debe calcular la coleccion activa desde `user.collection`. Debe redirigir a:

```text
/admin/verify-totp?collection=users&back=...
/admin/setup-totp?collection=users&back=...
```

La query `collection` es contexto de UI, no autorizacion. El provider debe seguir comparando pathnames normalizados para evitar loops.

Patron:

```ts
const collection = user?.collection
const verifyUrl = formatAdminURL({
    adminRoute: payload.config.routes.admin,
    path: collection ? `/verify-totp?collection=${encodeURIComponent(collection)}` : '/verify-totp',
})
```

Al armar `back`, se debe preservar el encoding actual. Si la URL ya tiene query params, usar `URLSearchParams` o helper dedicado para no concatenar manualmente `?` y `&`.

### 9.2 `TOTPSetup`

La vista debe:

- Resolver `user.collection`.
- Validar que la coleccion esta configurada.
- Obtener opciones TOTP para esa coleccion.
- Generar QR usando `issuer`, `algorithm`, `digits` y `period` resueltos.
- Pasar `collection` al formulario solo como contexto opcional.

El label puede seguir usando `user.email || user.username`. Si se quiere distinguir colecciones en apps autenticadoras, usar `issuer` diferenciado mediante `collectionOptions`.

### 9.3 `TOTPVerify`

La vista debe:

- Corregir la condicion que hoy consulta `strategy` en lugar de `_strategy`.
- Resolver opciones TOTP por coleccion para mostrar el largo correcto del token.
- Redirigir al dashboard si el usuario no tiene TOTP o si ya esta autenticado con `_strategy === 'totp'`.

Condicion recomendada:

```ts
if (!user.hasTotp || user._strategy === 'totp') {
    redirect(homeUrl)
}
```

Para evitar casts, definir un tipo de usuario interno que incluya `_strategy`.

### 9.4 `TOTPSetup` field y `TOTPField`

El campo UI vive dentro del documento del usuario. Por eso puede inferir la coleccion desde el contexto del field o desde `user.collection`.

Cambios:

- `Setup` debe agregar `collection` a la URL de setup si esta disponible.
- `Remove` debe enviar la solicitud al endpoint global, sin confiar en la query.
- `TOTPField` debe seguir ocultandose si el usuario autenticado no es el mismo documento.

### 9.5 Formularios cliente

`Setup/Form.tsx`, `Verify/Form.tsx` y `Remove/Form.tsx` pueden enviar:

```ts
body: JSON.stringify({
    ...Object.fromEntries(formData),
    collection,
})
```

Los endpoints solo deben usar ese valor para logs o mensajes de diagnostico. La autorizacion debe depender de `req.user.collection`.

## 10. Configuracion por coleccion

La necesidad real de configuracion por coleccion se concentra en `totp`, especialmente `issuer`, porque el usuario ve ese valor en la app autenticadora.

Diseno recomendado:

- Mantener `totp` global como default.
- Agregar `collectionOptions` para overrides por coleccion.
- Resolver opciones con prioridad: override por coleccion, luego global, luego defaults.

```ts
export function getTotpOptionsForCollection(args: {
    collection: CollectionSlug
    pluginOptions: NormalizedPayloadTOTPConfig
}) {
    const collectionOptions = args.pluginOptions.collectionOptions?.find(
        (item) => item.collection === args.collection,
    )

    return {
        algorithm: collectionOptions?.totp?.algorithm ?? args.pluginOptions.totp?.algorithm ?? 'SHA1',
        digits: collectionOptions?.totp?.digits ?? args.pluginOptions.totp?.digits ?? 6,
        issuer: collectionOptions?.totp?.issuer ?? args.pluginOptions.totp?.issuer ?? 'Payload',
        period: collectionOptions?.totp?.period ?? args.pluginOptions.totp?.period ?? 30,
    }
}
```

No se recomienda duplicar `forceSetup`, `disableAccessWrapper` o `forceWhiteBackgroundOnQrCode` por coleccion en el primer cambio. Son reglas de comportamiento del plugin completo y aumentan la matriz de pruebas.

## 11. Validacion y tipos sin `any` ni casts

El codigo actual contiene casts y `any` alrededor de `req`, `payload.update`, `payload.findByID` y `_strategy`. El nuevo codigo debe reducirlos en los caminos modificados.

### 11.1 Body guards

```ts
type SetupTotpBody = {
    secret: string
    token: string
}

function isSetupTotpBody(value: unknown): value is SetupTotpBody {
    if (!value || typeof value !== 'object') {
        return false
    }

    if (!('secret' in value) || !('token' in value)) {
        return false
    }

    return typeof value.secret === 'string' && typeof value.token === 'string'
}
```

### 11.2 Usuario TOTP interno

```ts
import type { CollectionSlug, TypedUser } from 'payload'

export type TotpStrategyName = 'api-key' | 'local-jwt' | 'totp' | string

export type TotpUser = TypedUser & {
    _strategy?: TotpStrategyName
    collection: CollectionSlug
    hasTotp: boolean
}
```

Si `TypedUser` ya incluye `collection`, no redeclararla. El objetivo es centralizar el contrato y dejar de repetir conversiones por archivo.

## 12. Seguridad y compatibilidad

### 12.1 Riesgos mitigados

- Colision por ids iguales en colecciones distintas: mitigada validando `collection` en JWT.
- Manipulacion del slug desde cliente: mitigada usando `req.user.collection` como fuente de autoridad.
- Endpoints duplicados: mitigado registrando rutas globales una sola vez.
- Ruptura de configuracion legacy: mitigada con fallback de `collection` a `collections`.
- Tokens antiguos sin `collection`: aceptados solo en modo mono-coleccion.

### 12.2 Riesgos residuales

- Con cookie unica, una segunda verificacion TOTP en otra coleccion puede sobrescribir la cookie TOTP anterior. Es aceptable para el primer cambio porque evita romper el nombre legacy de cookie.
- El access wrapper actual afecta colecciones y globals no protegidos. Se conserva por compatibilidad, pero debe documentarse en README.
- Configurar dos colecciones con el mismo `issuer` puede hacer que la app autenticadora muestre entradas poco distinguibles. Se resuelve con `collectionOptions`.

## 13. Plan de implementacion

1. Actualizar `src/types.ts`.
   - Hacer `collection` opcional.
   - Agregar `collections`.
   - Agregar `collectionOptions`.
   - Agregar `collection` al `TotpTokenPayload`.
   - Definir tipos internos para usuario TOTP y configuracion normalizada.

2. Crear utilities internas.
   - `normalizePluginOptions`.
   - `resolveTotpCollection`.
   - `getTotpOptionsForCollection`.
   - Type guards de bodies de endpoints.
   - Helper opcional `getTotpCookieName`.

3. Modificar `src/index.ts`.
   - Normalizar opciones.
   - Validar colecciones configuradas.
   - Usar `includes`.
   - Evitar duplicar estrategia.
   - Pasar opciones normalizadas a handlers y server props.

4. Adaptar endpoints.
   - `setup-totp`: resolver coleccion, validar body, actualizar secret y setear cookie con coleccion.
   - `verify-totp`: resolver coleccion, leer secret de esa coleccion y setear cookie con coleccion.
   - `remove-totp`: resolver coleccion, leer secret de esa coleccion, limpiar secret y cookie.

5. Adaptar cookies, estrategia y hooks.
   - Firmar JWT con `collection`.
   - Validar `collection` en `strategy`.
   - Soportar fallback legacy mono-coleccion.
   - Refrescar y borrar cookie de forma compatible.

6. Adaptar Admin UI.
   - Resolver coleccion activa en provider y views.
   - Agregar query `collection` en URLs.
   - Usar opciones TOTP por coleccion para QR y longitud del OTP.
   - Corregir uso de `_strategy` en `TOTPVerify`.

7. Actualizar README.
   - Documentar `collections`.
   - Documentar compatibilidad de `collection`.
   - Documentar `collectionOptions`.
   - Documentar comportamiento de cookie.

8. Agregar pruebas.
   - Unitarias para normalizacion, resolucion y JWT.
   - E2E legacy.
   - E2E multi-coleccion.

## 14. Plan de pruebas

### 14.1 Unitarias

- `normalizePluginOptions` con solo `collection`.
- `normalizePluginOptions` con solo `collections`.
- `normalizePluginOptions` con ambos y slugs duplicados.
- Error si no hay colecciones.
- Error si un slug configurado no existe.
- Error si una coleccion configurada no tiene `auth`.
- `getTotpOptionsForCollection` con default global.
- `getTotpOptionsForCollection` con override por coleccion.
- Type guards de `setup`, `verify` y `remove`.

### 14.2 Integracion de estrategia/cookie

- JWT nuevo contiene `collection`.
- `strategy` acepta usuario con mismo id y misma coleccion.
- `strategy` rechaza usuario con mismo id y distinta coleccion.
- Token legacy sin `collection` se acepta con una sola coleccion.
- Token legacy sin `collection` se rechaza con multiples colecciones.
- `afterRefresh` regenera cookie solo para el mismo usuario y coleccion.
- `afterLogout` elimina cookie legacy.

### 14.3 E2E legacy

Configuracion:

```ts
payloadTotp({
    collection: 'users',
    forceSetup: true,
})
```

Escenarios:

- Login redirige a `/admin/setup-totp` cuando no hay secret y `forceSetup` esta activo.
- Setup genera QR y guarda `totpSecret`.
- Despues de setup, la cookie `${cookiePrefix}-totp` existe.
- Logout elimina cookie.
- Nuevo login redirige a `/admin/verify-totp`.
- Verificacion exitosa permite entrar al dashboard sin recarga manual adicional.

### 14.4 E2E multi-coleccion

Configuracion:

```ts
payloadTotp({
    collections: ['users', 'super_users'],
    totp: {
        issuer: 'COLEGAPPS',
    },
})
```

Escenarios:

- Usuario de `users` configura TOTP y el secret queda en `users`.
- Usuario de `super_users` configura TOTP y el secret queda en `super_users`.
- `verify-totp` usa el secret de la coleccion del usuario autenticado.
- Un JWT TOTP de `users` no autentica a un usuario de `super_users` con el mismo id.
- La UI redirige a `/admin/verify-totp?collection=users` o `/admin/verify-totp?collection=super_users`.
- El setup y verify aparecen inmediatamente despues del login, sin requerir refresh manual.

### 14.5 Cookies multiples en el mismo navegador

Para el diseno inicial de cookie unica:

- Login como `users`, verificar TOTP, confirmar cookie con `collection: 'users'`.
- Login como `super_users`, verificar TOTP, confirmar cookie con `collection: 'super_users'`.
- Volver a una ruta autenticada de `users` debe requerir re-verificacion si la cookie fue sobrescrita por `super_users`.
- Confirmar que no se acepta una cookie con coleccion distinta.

Si se implementa `namespaceCookieByCollection` en un PR posterior:

- Confirmar coexistencia de `${cookiePrefix}-users-totp` y `${cookiePrefix}-super_users-totp`.
- Confirmar que logout de una coleccion borra su cookie namespaced y no rompe la otra.

## 15. Criterios de aceptacion

- `payloadTotp({ collection: 'users' })` compila y mantiene comportamiento actual.
- `payloadTotp({ collections: ['users', 'super_users'] })` compila y protege ambas colecciones.
- Cada coleccion protegida recibe `totpSecret`, `totpSecretUI`, `hasTotp`, hooks y estrategia `totp`.
- Los endpoints no usan un slug fijo de plugin para leer o escribir secrets.
- El JWT TOTP nuevo incluye `collection`.
- La estrategia `totp` valida id y coleccion.
- La UI Admin redirige correctamente a setup/verify para la coleccion activa.
- No se registran endpoints duplicados.
- Las pruebas legacy existentes siguen pasando.
- Las pruebas multi-coleccion cubren ids iguales en colecciones distintas.

## 16. Secuencia de flujo

```mermaid
sequenceDiagram
    participant Browser
    participant AdminUI
    participant Endpoint
    participant PayloadAuth
    participant Collection

    Browser->>AdminUI: Login con estrategia original
    AdminUI->>AdminUI: TOTPProvider lee user.collection
    AdminUI->>Browser: Redirect a verify-totp con collection en query
    Browser->>Endpoint: POST verify-totp
    Endpoint->>Endpoint: resolveTotpCollection desde req.user.collection
    Endpoint->>Collection: findByID showHiddenFields true
    Collection-->>Endpoint: totpSecret
    Endpoint->>Endpoint: valida token con otpauth
    Endpoint->>Browser: set cookie JWT con userId y collection
    Browser->>PayloadAuth: siguiente request
    PayloadAuth->>PayloadAuth: strategy totp valida JWT y coleccion
    PayloadAuth-->>AdminUI: user con _strategy totp
```

## 17. Notas para el desarrollador

- Mantener el PR pequeno: tipos, helpers, endpoints, estrategia, UI y pruebas.
- No cambiar el almacenamiento de `totpSecret`.
- No introducir una tabla o coleccion separada para secrets TOTP.
- No confiar en `collection` enviado por cliente para permisos.
- No cambiar el nombre de cookie por defecto en el primer cambio.
- Documentar cualquier fallback legacy en tests para evitar regresiones futuras.
