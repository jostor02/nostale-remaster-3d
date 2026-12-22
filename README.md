# Ecos de Capital — Remaster 3D fan-made

Juego web fan-made inspirado en NosTale, construido cosa por cosa.
**Sin afiliación** con Gameforge ni Entwell; proyecto personal sin ánimo de lucro.

Estado actual: **base online + laboratorio de personaje**. Pantalla de inicio
de sesión provisional y Kaen (el espadachín protagonista) solo, en un vacío de
estudio, para pulirlo al 100 % antes de meterlo en el juego. Sin entorno ni mapa todavía.

## Cómo jugar

Necesita servirse por HTTP (los módulos ES no cargan desde `file://`):

```bash
python3 -m http.server 8000
# abre http://localhost:8000
```

1. **Inicio de sesión provisional**: escribe cualquier usuario y contraseña y
   pulsa *Entrar a Capital*. No hay servidor ni cuentas reales: la contraseña
   no se guarda ni se envía a ningún sitio (**no uses una contraseña real**).
   Solo se recuerda tu nombre en el navegador para saludarte. Botón *Salir* arriba a la derecha.
2. Ya dentro está el **laboratorio de Kaen**.

### Controles

| Acción | Teclado / ratón | Móvil |
|---|---|---|
| Moverse | `W A S D` | Joystick |
| Correr | `Shift` | Joystick a fondo |
| Saltar | `Espacio` | Botón *Saltar* |
| Atacar (sprite) | `F` | Botón *⚔ Atacar* |
| Habilidad de fuego (sprite) | `Q` | Botón *🔥 Habilidad* |
| Sentarse / levantarse (sprite) | `C` | Botón *Sentarse* |
| Gestos (sprite) | `1` saludar · `2` reverencia · `3` reír · `4` pulgar arriba | — |
| Cambiar personaje | `V` rota sprite → riggeado → lego | Botón del HUD |
| Rotar cámara | Arrastrar | Arrastrar |
| Zoom | Rueda | Pellizco |

## Estructura del repo

```
index.html            Login provisional + laboratorio (PlayCanvas)
galacean-test.html    Prueba mínima del motor Galacean
css/style.css         Estilos del login y el HUD
js/main.js            Login, cámara orbital, movimiento, joystick
js/kaen-sprite.js     Kaen principal: sprite 2.5D billboard (8 direcciones, ataque/habilidad/sentarse/gestos)
js/kaen-sprites-data.js  Atlas de sprites WebP con alpha embebido en base64 (108 frames)
js/kaen-riggeado.js   Kaen 3D riggeado (Mesh2Motion, buffer base64) + cara detallada
js/kaen.js            Kaen procedural «lego» de reserva
assets/kaen-riggeado.gltf  Modelo de Jose con esqueleto y animaciones (pesos corregidos)
assets/kaen.obj       Modelo OBJ de Jose (solo referencia de diseño)
```

Sin build: HTML + módulos ES + motores por CDN con versión fijada
(PlayCanvas `2.24.2`, Galacean `1.6.13`). Funciona tal cual en GitHub Pages.

### Cómo está hecho Kaen

El personaje principal es ahora **Kaen en sprite 2.5D** (`js/kaen-sprite.js`):
un billboard 2D dentro del mundo 3D, como en NosTale, con las hojas de
sprites de proporciones humanas aprobadas por Jose recortadas en un atlas de
108 frames (idle respirando, sentado respirando, andar en 8 direcciones,
correr, ataques en 6 orientaciones, habilidad de fuego, salto y gestos;
izquierda espejada desde derecha). Con la **tecla V** (o el botón del HUD)
se rota entre sprite, el **modelo de Jose riggeado con Mesh2Motion**
(`assets/kaen-riggeado.gltf`, esqueleto humano con Idle, Walk, Sprint y Jump,
pesos de capa/bufanda/vaina corregidos y cara detallada pegada al hueso de
la cabeza, `js/kaen-riggeado.js`) y el Kaen **procedural poliédrico «lego»**
de reserva, para comparar. En `js/kaen.js`:

- **Primitivas y mallas low-poly propias** (facetadas a propósito), colores
  saturados con un toque de emisión tipo toon para que no se laven con la luz.
- **Cara detallada**: ojos ámbar con iris, pupila y brillo, pestañas, cejas,
  nariz, boca y rubor; parpadea y las pupilas siguen la mirada.
- **Jerarquía verdadera** (pelvis → torso → cabeza y brazos; pelvis →
  piernas), cada pieza rotando entera desde su pivote, con **solape en las
  juntas** (hombreras, manguitos, rodilleras, caña de bota) para que al
  moverse no se abran huecos ni se vea roto.
- **Andar y correr sin patinar**: trayectoria de pie con IK de dos huesos,
  fase que avanza por distancia recorrida y pie en apoyo retrocediendo
  exactamente a la velocidad del cuerpo. Brazos en contrafase,
  contrarrotación pelvis/torso, inclinación al acelerar, frenar y girar,
  salto recogido con aterrizaje flexionado y muelles en capa, bufanda,
  trenza, faldones y vaina. Idle vivo: respiración, mirada y balanceo.
- El OBJ (`assets/kaen.obj`) se conserva como **referencia de diseño**;
  ya no se carga en el juego.

## Desplegar en GitHub Pages

1. Sube el repo a GitHub.
2. *Settings → Pages → Build and deployment*: **Deploy from a branch**,
   rama `main`, carpeta `/ (root)`.
3. En un minuto estará en `https://<usuario>.github.io/<repo>/`.

No hace falta build ni GitHub Actions. Si algún día se pasa a npm/Vite,
habrá que cambiar el despliegue a Actions y documentarlo aquí.

## Motores: PlayCanvas vs Galacean

Jose trajo dos motores para probar. Conclusión tras probarlos en este repo:

| | PlayCanvas (principal) | Galacean (prueba) |
|---|---|---|
| Carga sin build | ✅ Un solo módulo ES por CDN (`playcanvas.mjs`), import map y listo | ⚠️ El paquete npm no trae un ESM único autocontenido: hay que usar el bundle `+esm` de jsDelivr o un bundler (Vite/esbuild) |
| Editor visual | ✅ Editor web maduro (opcional; aquí se trabaja solo con código) | ✅ Tiene editor web, menos conocido fuera de China |
| Licencia | MIT (motor) | MIT |
| GitHub Pages | ✅ Estático sin build | ✅ Estático si se usa el bundle CDN |
| glTF / animación | ✅ glTF con animación esquelética, blend trees, físicas | ✅ glTF y animación; ecosistema de ejemplos menor |
| Documentación / idioma | ✅ Inglés, amplia, foros y ejemplos | ⚠️ Mucha documentación y comunidad en chino; inglés más limitado |
| Comunidad | Grande, años de juegos web publicados | Creciendo, fuerte en minijuegos (Alipay/WeChat) |
| Rendimiento | Muy bueno en WebGL2/WebGPU | Muy bueno, enfoque mobile-first |

**Recomendación: PlayCanvas como motor principal** para este proyecto — se
carga sin build desde CDN, la documentación en inglés es amplia y el camino
a glTF con esqueleto (cuando Kaen tenga rig de verdad) está muy probado.
Galacean queda como prueba en `galacean-test.html`: arranca bien y rinde,
pero su fricción sin bundler y la documentación pesan para un proyecto que
se itera a mano en GitHub.

## Roadmap (cosa por cosa)

1. **Kaen al 100 %** en el laboratorio: forma, cara/pelo, texturas y movimiento.
2. **SP Guerrero de fuego** con el mismo método procedural «lego»
   (sin ruedas de fuego, andando como el personaje normal).
3. **Capital**: plaza, Comercial, Distrito Verde, La Aguja — pacífica, solo paseo.
4. **Inventario y panel de personaje** funcionales (equipar, estadísticas).
5. **Primera zona de combate fuera de Capital**: enemigos, barra de
   habilidades tipo NosTale, experiencia y botín.
6. **Online de verdad** (mucho más adelante): servidor, cuentas reales y
   multijugador. El login actual es solo provisional y local.

## Notas

- Proyecto fan-made sin afiliación ni ánimo de lucro.
- Sin secretos ni tokens en el repo. El login no autentica nada.
