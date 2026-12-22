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
| Rotar cámara | Arrastrar | Arrastrar |
| Zoom | Rueda | Pellizco |

## Estructura del repo

```
index.html            Login provisional + laboratorio (PlayCanvas)
galacean-test.html    Prueba mínima del motor Galacean
css/style.css         Estilos del login y el HUD
js/main.js            Login, cámara orbital, movimiento, joystick
js/kaen.js            Kaen: segmentación, pintura por zonas y animación
assets/kaen.obj       Modelo de Kaen (sin UVs; se pinta por zonas en código)
```

Sin build: HTML + módulos ES + motores por CDN con versión fijada
(PlayCanvas `2.24.2`, Galacean `1.6.13`). Funciona tal cual en GitHub Pages.

### Cómo está hecho Kaen

El OBJ viene en pose neutra, sin UVs ni materiales. En `js/kaen.js`:

- **Pintura por zonas** con colores por vértice según la posición original
  (pelo y trenza, bufanda carmesí, capa, coraza con emblema de llama, mangas
  marfil, cuero, botas, vaina).
- **Segmentación en piezas rígidas jerárquicas** (pelvis → torso → cabeza y
  brazos; pelvis → muslos → espinillas), cada una rotando entera desde su
  pivote. Nunca se deforman vértices: deformar la malla la rompe.
- **Solape en las articulaciones**: los triángulos de las bandas de junta se
  duplican en la pieza padre y la hija, para que al moverse no se abran
  huecos ni se vea el modelo "roto".
- **Animación procedural con peso**: idle vivo (respiración, mirada, capa),
  andar y correr con fase sincronizada con el desplazamiento, brazos en
  contrafase, rodillas que flexionan en la fase de balanceo, rebote de pelvis
  y salto con recogida y aterrizaje.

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
2. **SP Guerrero de fuego** con el mismo método (modelo en pose neutra,
   segmentado, sin deformar la malla; sin ruedas de fuego, andando).
3. **Capital**: plaza, Comercial, Distrito Verde, La Aguja — pacífica, solo paseo.
4. **Inventario y panel de personaje** funcionales (equipar, estadísticas).
5. **Primera zona de combate fuera de Capital**: enemigos, barra de
   habilidades tipo NosTale, experiencia y botín.
6. **Online de verdad** (mucho más adelante): servidor, cuentas reales y
   multijugador. El login actual es solo provisional y local.

## Notas

- Proyecto fan-made sin afiliación ni ánimo de lucro.
- Sin secretos ni tokens en el repo. El login no autentica nada.
